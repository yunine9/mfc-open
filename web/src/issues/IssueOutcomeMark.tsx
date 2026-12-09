export function IssueOutcomeMark({ passed }: { passed: boolean | null }) {
  if (passed === null) return "—";
  return <span role="img" aria-label={passed ? "达成" : "未达成"}
    className={passed ? "font-semibold text-success" : "font-semibold text-danger"}>{passed ? "✓" : "✗"}</span>;
}
