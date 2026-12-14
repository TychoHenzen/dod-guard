// What a base branch's protection looks like to the finalization proof: the saved response of its
// required_status_checks endpoint, as gh prints it, with the same names in checks and in the older contexts list.
export const protectionFor = (contexts) => ({
  strict: false,
  contexts,
  checks: contexts.map((context) => ({
    context,
    // biome-ignore lint/style/useNamingConvention: GitHub's own field name.
    app_id: 15_368,
  })),
});
// The contexts of the checkpoint rows the harness writes, and the protection that requires exactly those.
export const CHECKPOINT_CONTEXTS = ["build-test", "quality-guard"];
export const PROTECTION_904 = protectionFor(CHECKPOINT_CONTEXTS);
