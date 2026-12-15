export function canSeeWati(role) {
  return role === "manager" || role === "super_admin";
}
