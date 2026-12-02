// Git moves only the outer repository on a switch, a merge, or a merge abort,
// so each submodule's working tree stays at the commit the old HEAD recorded.
// The checkout then looks dirty, and a whole-tree `git add -A` would record
// that old pointer and undo the submodule change the new HEAD carries. Every
// complete-pr helper that moves HEAD runs this command afterwards.
//
// It checks out each initialized submodule, nested ones too, at the commit the
// index records, and fetches that commit when the clone lacks it. It leaves out
// --init, so a submodule the checkout never initialized stays uninitialized,
// and in a repository with no submodules it does nothing. When a submodule
// holds its own edits that the checkout would overwrite, git refuses and exits
// non-zero, so no edit is lost without a trace.
export const SUBMODULE_UPDATE = Object.freeze(["submodule", "update", "--recursive", "-q"]);
