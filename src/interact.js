import fs from 'node:fs/promises';
import path from 'node:path';
import { Octokit } from '@octokit/rest';
import { readState, writeState } from './state.js';

const RATE_LIMIT_MS = 60 * 60 * 1000;
const ALLOWED_ACTIONS = new Set(['feed', 'pet', 'name']);

export function sanitizeName(raw) {
  return String(raw ?? '')
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20)
    .trim();
}

export function isDragonIssue(issue) {
  const title = String(issue?.title ?? '').trim();
  if (/^\[dragon:/i.test(title)) return true;
  const labels = Array.isArray(issue?.labels) ? issue.labels : [];
  return labels.some((l) => String(typeof l === 'string' ? l : l?.name ?? '').toLowerCase() === 'dragon');
}

export function parseIssueAction(title, body = '') {
  const cleanTitle = String(title ?? '').trim();
  const tagMatch = /^\[dragon:(feed|pet|name)\]\s*(.*)$/i.exec(cleanTitle);
  let action = tagMatch ? tagMatch[1].toLowerCase() : null;
  let titleRest = tagMatch ? tagMatch[2].trim() : '';

  if (!action) {
    if (/^feed(?:\s+the\s+dragon)?$/i.test(cleanTitle)) action = 'feed';
    else if (/^pet(?:\s+the\s+dragon)?$/i.test(cleanTitle)) action = 'pet';
    else if (/^name(?:\s+the\s+dragon)?(?:\s*:\s*|\s+)(.+)$/i.test(cleanTitle)) {
      action = 'name';
      titleRest = cleanTitle.replace(/^name(?:\s+the\s+dragon)?(?:\s*:\s*|\s+)/i, '').trim();
    } else if (/^name(?:\s+the\s+dragon)?$/i.test(cleanTitle)) {
      action = 'name';
    }
  }

  if (!action || !ALLOWED_ACTIONS.has(action)) return null;
  if (action !== 'name') return { action };

  const bodyLines = String(body ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('<!--') && !line.startsWith('#'));

  let rawName = '';
  for (const line of bodyLines) {
    const labeled = /^name\s*:\s*(.+)$/i.exec(line);
    if (labeled) {
      rawName = labeled[1];
      break;
    }
  }
  if (!rawName && titleRest && !/^name\s+the\s+dragon$/i.test(titleRest)) {
    rawName = titleRest;
  }
  if (!rawName && bodyLines.length) {
    rawName = bodyLines[0];
  }

  const name = sanitizeName(rawName);
  if (!name) return { action: 'name', name: '' };
  return { action: 'name', name };
}

export function applyInteraction({
  actor,
  owner,
  allowVisitors = false,
  title,
  body = '',
  state = null,
  now = new Date()
}) {
  const cleanActor = String(actor ?? '').trim();
  const cleanOwner = String(owner ?? '').trim();
  if (!cleanActor || (!allowVisitors && cleanActor.toLowerCase() !== cleanOwner.toLowerCase())) {
    return {
      ok: false,
      reason: 'unauthorized',
      message: `Thanks for visiting! Only @${cleanOwner || 'the repository owner'} can interact with this dragon right now.`
    };
  }

  const parsed = parseIssueAction(title, body);
  if (!parsed) {
    return {
      ok: false,
      reason: 'invalid_action',
      message: 'Unsupported action. Use the Feed, Pet, or Name issue templates.'
    };
  }

  if (parsed.action === 'name' && !parsed.name) {
    return {
      ok: false,
      reason: 'invalid_name',
      message: 'Please provide a valid dragon name using `[A-Za-z0-9 _-]` (max 20 characters).'
    };
  }

  const baseState = state && state.schemaVersion === 1
    ? structuredClone(state)
    : { schemaVersion: 1, generatedAt: now.toISOString(), login: cleanOwner };
  const interactions = baseState.interactions || {};
  const lastByUser = interactions.lastByUser || {};
  const key = cleanActor.toLowerCase();
  const lastTs = lastByUser[key] ? Date.parse(lastByUser[key]) : NaN;

  if (Number.isFinite(lastTs)) {
    const elapsed = now.getTime() - lastTs;
    if (elapsed >= 0 && elapsed < RATE_LIMIT_MS) {
      const retryMinutes = Math.max(1, Math.ceil((RATE_LIMIT_MS - elapsed) / 60000));
      return {
        ok: false,
        reason: 'rate_limited',
        retryMinutes,
        message: `Rate limit: @${cleanActor} can interact once per hour. Try again in ~${retryMinutes} min.`
      };
    }
  }

  const nextInteractions = {
    ...interactions,
    lastByUser: {
      ...lastByUser,
      [key]: now.toISOString()
    }
  };

  let message = '';
  if (parsed.action === 'feed') {
    nextInteractions.fedAt = now.toISOString();
    message = 'The dragon happily munched on your snack (+25 hunger)!';
  } else if (parsed.action === 'pet') {
    nextInteractions.pettedAt = now.toISOString();
    message = 'The dragon purred and got heart eyes!';
  } else if (parsed.action === 'name') {
    baseState.petName = parsed.name;
    message = `The dragon is now named **${parsed.name}**!`;
  }

  baseState.interactions = nextInteractions;
  return {
    ok: true,
    action: parsed.action,
    name: parsed.name || null,
    message,
    state: baseState
  };
}

export function processIssueBatch({
  issues = [],
  owner,
  allowVisitors = false,
  state = null,
  now = new Date()
}) {
  const sorted = [...issues]
    .filter(isDragonIssue)
    .sort((a, b) => (Number(a.number) || 0) - (Number(b.number) || 0));

  let currentState = state;
  let anyApplied = false;
  const outcomes = [];

  for (const issue of sorted) {
    const res = applyInteraction({
      actor: issue.actor ?? issue.user?.login,
      owner,
      allowVisitors,
      title: issue.title,
      body: issue.body,
      state: currentState,
      now
    });
    if (res.ok) {
      currentState = res.state;
      anyApplied = true;
    }
    outcomes.push({
      number: issue.number,
      applied: res.ok,
      reason: res.reason || null,
      reply: res.message
    });
  }

  return { anyApplied, state: currentState, outcomes };
}

function argValue(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : undefined;
}

async function runFinalize() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const fullRepo = process.env.GITHUB_REPOSITORY || '';
  const [owner, repo] = fullRepo.split('/');
  const outcomesPath = path.resolve(process.env.OUTCOMES_FILE || path.join(process.env.RUNNER_TEMP || '.', 'dragon-outcomes.json'));
  const outcomes = JSON.parse(await fs.readFile(outcomesPath, 'utf8'));
  const octokit = new Octokit({ auth: token, userAgent: 'github-profile-dragon/1.0' });

  for (const item of outcomes) {
    if (!item.number) continue;
    await octokit.rest.issues.createComment({ owner, repo, issue_number: item.number, body: item.reply });
    await octokit.rest.issues.update({ owner, repo, issue_number: item.number, state: 'closed' });
  }
}

async function runCli() {
  if (process.argv.includes('--finalize')) {
    await runFinalize();
    return;
  }

  const isMock = process.argv.includes('--mock-issue');
  const defaultState = isMock ? 'previews/mock/pet-state.json' : 'assets/pet-state.json';
  const statePath = path.resolve(process.env.PET_STATE || defaultState);
  const previous = await readState(statePath);
  const owner = process.env.REPO_OWNER || process.env.GITHUB_REPOSITORY_OWNER || (isMock ? 'octocat' : '');
  const allowVisitors = process.env.PET_ALLOW_VISITORS === 'true';

  if (process.argv.includes('--batch')) {
    const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
    const fullRepo = process.env.GITHUB_REPOSITORY || '';
    const [repoOwner, repoName] = fullRepo.split('/');
    const octokit = new Octokit({ auth: token, userAgent: 'github-profile-dragon/1.0' });
    const { data: openIssues } = await octokit.rest.issues.listForRepo({
      owner: repoOwner,
      repo: repoName,
      state: 'open',
      sort: 'created',
      direction: 'asc',
      per_page: 50
    });
    const issues = openIssues.filter((it) => !it.pull_request);
    const triggerNum = Number(process.env.ISSUE_NUMBER);
    if (triggerNum && !issues.some((it) => it.number === triggerNum)) {
      issues.push({
        number: triggerNum,
        title: process.env.ISSUE_TITLE,
        body: process.env.ISSUE_BODY,
        user: { login: process.env.ISSUE_AUTHOR },
        labels: []
      });
    }

    const batch = processIssueBatch({ issues, owner, allowVisitors, state: previous, now: new Date() });
    if (batch.anyApplied) {
      await writeState(statePath, batch.state);
    }

    const outcomesPath = path.resolve(process.env.OUTCOMES_FILE || path.join(process.env.RUNNER_TEMP || '.', 'dragon-outcomes.json'));
    await fs.mkdir(path.dirname(outcomesPath), { recursive: true });
    await fs.writeFile(outcomesPath, JSON.stringify(batch.outcomes, null, 2), 'utf8');

    for (const o of batch.outcomes) {
      console.log(`#${o.number} [${o.applied ? 'applied' : o.reason}]: ${o.reply}`);
    }
    if (process.env.GITHUB_OUTPUT) {
      await fs.appendFile(process.env.GITHUB_OUTPUT, `applied=${batch.anyApplied ? 'true' : 'false'}\n`, 'utf8');
    }
    return;
  }

  const actor = argValue('--actor') ?? process.env.ISSUE_AUTHOR ?? (isMock ? owner : '');
  const title = argValue('--title') ?? process.env.ISSUE_TITLE ?? (isMock ? '[dragon:pet] Pet the dragon' : '');
  const body = argValue('--body') ?? process.env.ISSUE_BODY ?? '';

  const result = applyInteraction({ actor, owner, allowVisitors, title, body, state: previous, now: new Date() });
  if (result.ok) {
    await writeState(statePath, result.state);
  }
  console.log(result.message);

  if (process.env.GITHUB_OUTPUT) {
    const lines = [
      `applied=${result.ok ? 'true' : 'false'}`,
      `reply=${result.message.replace(/\r?\n/g, ' ')}`
    ];
    await fs.appendFile(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`, 'utf8');
  }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('interact.js')) {
  if (
    process.argv.includes('--mock-issue') ||
    process.argv.includes('--batch') ||
    process.argv.includes('--finalize') ||
    process.env.ISSUE_TITLE !== undefined
  ) {
    await runCli();
  }
}
