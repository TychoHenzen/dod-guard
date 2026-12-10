// The subject of the restart commit that restart-branch.mjs writes, and the match resume-state-git.mjs uses to find
// where a restart began. One module holds both, so the commit the restart writes is the one resume recognizes.
const RESTART_SUBJECT = /^chore: restart #\d+ from \S+ after a superseded design$/u;

const restartSubject = (issue, base) => `chore: restart #${issue} from ${base} after a superseded design`;
const isRestartSubject = (subject) => RESTART_SUBJECT.test(subject);

export { isRestartSubject, restartSubject };
