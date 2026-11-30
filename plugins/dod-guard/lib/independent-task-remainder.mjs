// A childless task cannot be closed on its own, so marking it independent is wrong at
// planning time. The flag changes nothing a delivery proves, so only the refinement
// proof applies this rule.

function trimmed(value) {
  return typeof value === "string" ? value.trim() : "";
}

function flaggedWithoutChild(task) {
  return Boolean(task) && typeof task === "object" && task.independent === true && !trimmed(task.child);
}

function taskRemainder(task, index) {
  if (!flaggedWithoutChild(task)) return [];
  const label = trimmed(task.id) || `task entry ${index + 1}`;
  return [`${label} is marked independent but has no linked child issue`];
}

function independentTaskRemainder(tasks) {
  if (!Array.isArray(tasks)) return [];
  return tasks.flatMap(taskRemainder);
}

export { independentTaskRemainder };
