import AxeBuilder from "@axe-core/playwright";
export async function accessibilityViolations(
  page: ConstructorParameters<typeof AxeBuilder>[0]["page"],
  selector?: string,
) {
  const scan = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
    "wcag22aa",
  ]);
  if (selector) scan.include(selector);
  const { violations } = await scan.analyze();
  return violations;
}
