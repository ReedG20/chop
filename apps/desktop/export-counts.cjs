// Called from the main process only. The renderer controls reporting, but can't
// supply an event, a destination, or properties to send with it.
function countExport(
  { reportingEnabled, testing, cloud, succeeded },
  env = process.env,
  send = fetch
) {
  if (
    reportingEnabled !== true ||
    testing ||
    !cloud ||
    typeof succeeded !== "boolean" ||
    env.DO_NOT_TRACK === "1" ||
    env.CHOP_TELEMETRY_ENABLED === "false" ||
    env.CI ||
    env.GITHUB_ACTIONS ||
    env.GITLAB_CI ||
    env.JENKINS_URL
  )
    return
  return send(cloud + "/api/mutation", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(3500),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: "exports:count",
      args: { succeeded },
      format: "json",
    }),
  }).catch(() => {})
}
module.exports = { countExport }
