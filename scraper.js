export const MONITORED_SOURCES = [
  { name: "LinkedIn Jobs", region: "Global Remote", url: "https://www.linkedin.com/jobs/biomedical-engineer-jobs/" },
  { name: "Naukri MedTech", region: "India & Asia-Pacific", url: "https://www.naukri.com/biomedical-engineer-jobs" },
  { name: "Indeed Biomedical", region: "North America", url: "https://www.indeed.com/q-biomedical-engineer-jobs.html" },
  { name: "NHS Jobs", region: "Europe", url: "https://www.jobs.nhs.uk/" },
  { name: "Bayt Healthcare", region: "Middle East & Africa", url: "https://www.bayt.com/en/international/jobs/biomedical-engineer-jobs/" }
];

const SAMPLE_JOBS = [
  {
    id: "bm-linkedin-101",
    title: "Biomedical & Clinical Equipment Engineer",
    company: "Apollo Hospitals Group",
    contactEmail: "careers@apollohospitals.com",
    contactPhone: "+91 44 2829 3333",
    contactAddress: "21 Greams Lane, Off Greams Road, Chennai, Tamil Nadu, India",
    location: "Chennai, India",
    region: "India & Asia-Pacific",
    specialty: "Clinical Engineering",
    experienceLevel: "FRESHER",
    experienceLabel: "Fresher / Entry (0-1 Yr)",
    salary: "INR 4.2L - 6.5L / yr",
    postedDate: "Today",
    isToday: true,
    sourceName: "LinkedIn Jobs",
    url: "https://www.linkedin.com/jobs/view/biomedical-clinical-equipment-engineer-apollo/",
    portalUrl: "https://www.linkedin.com/jobs/biomedical-engineer-jobs/",
    skills: ["Biomedical Instrumentation", "Patient Monitoring", "Calibration", "Preventive Maintenance", "IEC 60601"],
    description: "Maintain and calibrate ICU patient monitors, infusion systems, and clinical diagnostic equipment while supporting biomedical safety audits.",
    requirements: [
      "B.E. / B.Tech in Biomedical Engineering or equivalent",
      "Understanding of IEC 60601 electrical safety and preventive maintenance",
      "Willingness to support hospital clinical wards and biomedical teams"
    ]
  },
  {
    id: "bm-linkedin-102",
    title: "Senior MRI & CT Field Service Engineer",
    company: "Siemens Healthineers",
    contactEmail: "talent.healthineers@siemens-healthineers.com",
    contactPhone: "+49 9131 84 0",
    contactAddress: "Henkestrasse 127, 91052 Erlangen, Germany",
    location: "Munich / Remote Field, Germany",
    region: "Europe",
    specialty: "Bioinformatics & Imaging",
    experienceLevel: "EXPERIENCED",
    experienceLabel: "Experienced (2+ Yrs)",
    salary: "EUR 68,000 - 85,000 / yr",
    postedDate: "Today",
    isToday: true,
    sourceName: "LinkedIn Jobs",
    url: "https://www.linkedin.com/jobs/view/senior-mri-ct-field-service-engineer-siemens/",
    portalUrl: "https://www.linkedin.com/jobs/biomedical-engineer-jobs/",
    skills: ["MRI", "CT", "Medical Imaging", "ISO 13485", "Calibration"],
    description: "Provide on-site installation, preventive maintenance, image quality calibration, and troubleshooting for MRI and CT scanners.",
    requirements: [
      "2+ years hands-on experience servicing diagnostic imaging systems (MRI/CT)",
      "Familiarity with ISO 13485 quality documentation and hospital safety protocols",
      "Strong diagnostic troubleshooting and customer communication skills"
    ]
  },
  {
    id: "bm-indeed-103",
    title: "Dialysis & Critical Care Biomedical Specialist",
    company: "Fresenius Medical Care",
    contactEmail: "recruiting@freseniusmedicalcare.com",
    contactPhone: "+1 781 699 9000",
    contactAddress: "920 Winter Street, Waltham, MA 02451, USA",
    location: "Boston, MA, USA",
    region: "North America",
    specialty: "Clinical Engineering",
    experienceLevel: "EXPERIENCED",
    experienceLabel: "Experienced (2+ Yrs)",
    salary: "$78,000 - $96,000 / yr",
    postedDate: "Yesterday",
    isToday: false,
    sourceName: "Indeed Biomedical",
    url: "https://www.indeed.com/viewjob?jk=fresenius-dialysis-biomed-specialist",
    portalUrl: "https://www.indeed.com/q-biomedical-engineer-jobs.html",
    skills: ["Dialysis", "Biomedical Instrumentation", "Preventive Maintenance", "Calibration", "ISO 13485"],
    description: "Support hemodialysis machines, water treatment systems, and clinical safety checks across regional dialysis clinics.",
    requirements: [
      "Associate or Bachelor degree in Biomedical Engineering Technology",
      "Experience with dialysis systems or biomedical calibration",
      "Valid driver's license for clinic visits"
    ]
  }
];

export async function fetchGlobalBiomedJobs() {
  return SAMPLE_JOBS.map((job) => ({ ...job }));
}
