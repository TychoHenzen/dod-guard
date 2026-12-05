// Directory arithmetic for the width sources that search for a config from a
// file's own directory up to the scan root.

export const joinRel = (dir, name) => (dir === "" ? name : `${dir}/${name}`);

/** The directories above a root-relative POSIX path, nearest first, "" last. */
export function ancestorDirs(relFile) {
  const dirs = [];
  let dir = relFile;
  do {
    dir = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
    dirs.push(dir);
  } while (dir !== "");
  return dirs;
}
