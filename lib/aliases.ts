// Pre-filled comic aliases, so a guest can join a room in one tap and still edit the name.
const FIRST = ["CAPTAIN", "DOCTOR", "SERGEANT", "AGENT", "PROFESSOR", "DUCHESS", "COACH", "MAYOR", "BARON", "NURSE"];
const LAST = ["TOAST", "WAFFLE", "NOODLE", "PICKLE", "MUFFIN", "BISCUIT", "PRETZEL", "DUMPLING", "MEATLOAF", "CRUMPET", "PANCAKE", "BAGEL"];

export function randomAlias(): string {
  const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
  return `${pick(FIRST)} ${pick(LAST)}`;
}
