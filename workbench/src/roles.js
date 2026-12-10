// Roles on the website: admin | user | tester. The server is the authority; this only
// decides what the interface shows.
// Testers (and admins) get features that are still in testing. Add a feature id here to
// hide it from ordinary users; remove it when the feature is released to everyone.
export const BETA_FEATURES = new Set([]);
export const roleOf = user => ['admin','user','tester'].includes(user?.role) ? user.role : 'user';
export const isBetaUser = user => ['admin','tester'].includes(roleOf(user));
export const hasBeta = (user, feature) => !BETA_FEATURES.has(feature) || isBetaUser(user);
