#!/usr/bin/env node
/**
 * backend-monitor.mjs
 * Zero-dependency Node.js 18+ background worker that polls global biomedical job feeds
 * every 5 minutes (300,000 ms), saves unseen listings to biomed-jobs-db.json,
 * and evaluates >=75% and >=85% resume matches for dynamic user-configured alert recipients.
 *
 * Usage: ALERT_EMAIL="you@example.com" BIOMED_FEED_URL="<your-feed-endpoint>" node backend-monitor.mjs
 * Or configure multiple recipients in ./biomed-subscribers.json: ["user1@example.com", "user2@example.com"]
 */

import fs from "node:fs";
import path from "node:path";

const POLL_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const DB_PATH = path.resolve("./biomed-jobs-db.json");
const SUBSCRIBERS_PATH = path.resolve("./biomed-subscribers.json");
const FEED_URL = process.env.BIOMED_FEED_URL || "";

const CANDIDATE_SKILLS = [
  "biomedical", "clinical", "medical device", "imaging", "mri", "ct",
  "dialysis", "patient monitoring", "iec 60601", "iso 13485", "calibration", "maintenance"
];

function getAlertRecipients() {
  const recipients = new Set();
  const envEmails = (process.env.ALERT_EMAIL || process.env.ALERT_EMAILS || "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  envEmails.forEach((e) => recipients.add(e));

  try {
    const raw = JSON.parse(fs.readFileSync(SUBSCRIBERS_PATH, "utf8"));
    const list = Array.isArray(raw) ? raw : Array.isArray(raw.emails) ? raw.emails : [];
    list.map((e) => String(e).trim()).filter(Boolean).forEach((e) => recipients.add(e));
  } catch {
    // No subscribers file present yet
  }

  return Array.from(recipients);
}

function loadDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  } catch {
    return { seenIds: [], jobs: [] };
  }
}

function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function computeMatchScore(text) {
  const lower = text.toLowerCase();
  const hits = CANDIDATE_SKILLS.filter((skill) => lower.includes(skill));
  return Math.min(99, Math.round(45 + (hits.length / CANDIDATE_SKILLS.length) * 55));
}

async function pollOnce() {
  const db = loadDb();
  const seen = new Set(db.seenIds);
  const newHighMatches = [];
  const recipients = getAlertRecipients();

  if (FEED_URL) {
    try {
      const res = await fetch(FEED_URL);
      if (res.ok) {
        const data = await res.json();
        for (const job of data.jobs || []) {
          const id = `feed-${job.id}`;
          if (seen.has(id)) continue;
          seen.add(id);

          const score = computeMatchScore(`${job.title} ${job.description}`);
          const isFresher = /junior|entry|intern|graduate/i.test(job.title);
          const record = {
            id,
            title: job.title,
            company: job.company_name,
            contactEmail: job.contact_email || "",
            location: job.candidate_required_location || "Global Remote",
            experienceTrack: isFresher ? "FRESHER (0-1 Yr)" : "EXPERIENCED (2+ Yrs)",
            matchScore: score,
            url: job.url,
            discoveredAt: new Date().toISOString()
          };
          db.jobs.unshift(record);
          if (score >= 75) newHighMatches.push(record);
        }
      }
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Feed poll error:`, err.message);
    }
  }

  db.seenIds = Array.from(seen);
  saveDb(db);

  console.log(`[${new Date().toISOString()}] 5-min check complete. Total stored: ${db.jobs.length}. New >=75% matches: ${newHighMatches.length}`);
  if (newHighMatches.length > 0 && recipients.length === 0) {
    console.warn("  -> No dynamic alert recipients configured. Set ALERT_EMAIL or add emails to biomed-subscribers.json.");
  }
  for (const m of newHighMatches) {
    const tier = m.matchScore >= 85 ? ">=85% TOP MATCH" : ">=75% HIGH MATCH";
    for (const email of recipients) {
      console.log(`  -> ALERT [${tier}] (${m.matchScore}%) for ${email}: ${m.title} @ ${m.company} (${m.url})`);
    }
  }
}

const initialRecipients = getAlertRecipients();
console.log(
  initialRecipients.length
    ? `Starting BioMed Careers Global 5-Minute Monitor for ${initialRecipients.join(", ")}...`
    : "Starting BioMed Careers Global 5-Minute Monitor (no ALERT_EMAIL or biomed-subscribers.json configured yet)..."
);
await pollOnce();
setInterval(pollOnce, POLL_INTERVAL_MS);
