/**
 * matcher.js
 * Calculates resume & profile skill match percentage (75% & 85% thresholds)
 * and prepares structured email alert digests for dynamic user-configured recipients.
 */

export function evaluateJobMatch(job, profile) {
  const userTokens = new Set();

  const skillList = (profile.skills || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  skillList.forEach((s) => {
    userTokens.add(s);
    s.split(/\W+/).forEach((w) => {
      if (w.length > 2) userTokens.add(w);
    });
  });

  const resumeCorpus = `${profile.headline || ""} ${profile.education || ""} ${profile.workHistory || ""} ${profile.resumeText || ""}`.toLowerCase();
  resumeCorpus.split(/\W+/).forEach((w) => {
    if (w.length > 2) userTokens.add(w);
  });

  const jobSkills = Array.isArray(job.skills) ? job.skills : [];
  const matchedSkills = [];
  const missingSkills = [];

  jobSkills.forEach((skill) => {
    const lower = skill.toLowerCase();
    const words = lower.split(/\W+/).filter((w) => w.length > 2);
    const isHit =
      userTokens.has(lower) ||
      resumeCorpus.includes(lower) ||
      words.some((w) => userTokens.has(w));
    if (isHit) {
      matchedSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  });

  const skillRatio = jobSkills.length > 0 ? matchedSkills.length / jobSkills.length : 0.75;

  const userYears = Number(profile.experienceYears || 0);
  const expFit =
    job.experienceLevel === "FRESHER"
      ? userYears <= 2 ? 1.0 : 0.85
      : userYears >= 2 ? 1.0 : 0.65;

  const domainBonus = resumeCorpus.includes("biomedical") || resumeCorpus.includes("clinical") || resumeCorpus.includes("medical") ? 0.08 : 0;

  const rawScore = (skillRatio * 0.72 + expFit * 0.20 + domainBonus) * 100;
  const score = Math.min(99, Math.max(40, Math.round(rawScore)));

  return {
    score,
    is75Plus: score >= 75,
    is85Plus: score >= 85,
    matchedSkills,
    missingSkills,
    summary: `Matched ${matchedSkills.length}/${jobSkills.length} core skills (${matchedSkills.join(", ") || "General Biomedical"}). Experience fit: ${job.experienceLabel}.`
  };
}

export function buildMatchAlertEmail(recipientEmail, highMatchJobs, threshold = 75, recipientName = "") {
  const greetingName = String(recipientName || "").trim() || "Candidate";
  const subject = `[BioMed Careers Global] ${highMatchJobs.length} New Biomedical Job(s) >= ${threshold}% Resume Match`;
  const lines = [
    `Hello ${greetingName},`,
    ``,
    `Our 5-minute global biomedical job monitor found ${highMatchJobs.length} role(s) matching >= ${threshold}% of your profile & CV:`,
    ``
  ];

  highMatchJobs.forEach((job, idx) => {
    lines.push(
      `${idx + 1}. ${job.title} — ${job.company} (${job.location})`,
      `   Match Score: ${job.match.score}% | Track: ${job.experienceLabel} | Salary: ${job.salary}`,
      `   Employer Contact: ${job.contactEmail || "See posting"}`,
      `   Original Source: ${job.sourceName} (${job.url})`,
      ``
    );
  });

  return { to: recipientEmail, subject, body: lines.join("\n") };
}
