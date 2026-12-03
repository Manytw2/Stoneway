export const difficultyLabels: Record<string, string> = {
  Easy: "简单",
  Medium: "中等",
  Hard: "困难",
};

export function Difficulty({ value }: { value: string }) {
  if (!value) return null;
  const tone = /Easy|简单/i.test(value)
    ? "easy"
    : /Hard|困难/i.test(value)
      ? "hard"
      : "medium";
  return (
    <span className={`plan-difficulty ${tone}`}>
      {difficultyLabels[value] ?? value}
    </span>
  );
}
