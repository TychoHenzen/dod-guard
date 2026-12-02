// Git leaves each submodule at the old HEAD's commit when it moves HEAD, and a
// later `git add -A` would record that stale pointer. Every complete-pr move of
// HEAD runs this after it. Without --init, an uninitialized submodule stays so.
export const SUBMODULE_UPDATE = Object.freeze(["submodule", "update", "--recursive", "-q"]);
