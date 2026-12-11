export const sites = [
  { id: "main", label: "Production", url: "https://ai-skills-main.vercel.app", branch: "main" },
  { id: "stage", label: "Pre-prod", url: "https://ai-skills-stage.vercel.app", branch: "stage" },
];

export function ist(iso) {
  if (!iso) return "Unknown";
  const when = new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${when} IST`;
}
