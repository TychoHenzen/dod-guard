
$ErrorActionPreference = 'Stop'
. $env:DOD_GUARD_RELEASE_VERIFICATION
$fixtureStage = $env:DOD_GUARD_FAILURE_STAGE
$publishedSha = 'fedcba9876543210fedcba9876543210fedcba98'
$parentSha = '0123456789abcdef0123456789abcdef01234567'
$otherSha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
$version = '5.4.56'
# The plugin the release verification is asked to confirm. Any plugin but dod-guard gets its own
# registration at $releasedVersion beside dod-guard's at $version, so a check against the wrong
# registration fails on the version.
$releasedPlugin = if ($env:DOD_GUARD_FIXTURE_PLUGIN) { $env:DOD_GUARD_FIXTURE_PLUGIN } else { 'dod-guard' }
$releasedVersion = if ($releasedPlugin -eq 'dod-guard') { $version } else { '0.8.9' }
$protectionEndpoint = 'repos/TychoHenzen/dod-guard/branches/master/protection'
$adminEndpoint = $protectionEndpoint + '/enforce_admins'
$checksPath = '/commits/' + $publishedSha + '/check-runs?per_page=100'
$checksEndpoint = $protectionEndpoint.Replace('/branches/master/protection', $checksPath)
$requiredChecks = @('build-test', 'plugin-config', 'static-analysis', 'package-integrity')
$protection = [pscustomobject]@{
  url = 'https://api.github.com/repos/TychoHenzen/dod-guard/branches/master/protection'
  enforce_admins = [pscustomobject]@{ enabled = $true }
  allow_force_pushes = [pscustomobject]@{ enabled = $true }
  required_status_checks = [pscustomobject]@{
    contexts = $requiredChecks
    checks = @(
      [pscustomobject]@{ context = 'build-test' }
      [pscustomobject]@{ context = 'plugin-config' }
      [pscustomobject]@{ context = 'static-analysis' }
      [pscustomobject]@{ context = 'package-integrity' }
    )
  }
}
function New-FixtureCheckRun([string]$Name, [string]$Conclusion) {
  [pscustomobject]@{
    name = $Name
    head_sha = $publishedSha
    status = 'completed'
    conclusion = $Conclusion
  }
}
function New-FixtureHttpOutput([string]$Body) {
  $nl = [string][char]10
  'HTTP/2.0 200 OK' + $nl + 'Content-Type: application/json' + $nl + $nl + $Body
}
$checkRuns = @(foreach ($name in $requiredChecks) { New-FixtureCheckRun $name 'success' })
if ($fixtureStage -eq 'checks') { $checkRuns = @($checkRuns | Select-Object -First 3) }
if ($fixtureStage -eq 'duplicate-check') {
  $checkRuns = @(
    New-FixtureCheckRun 'build-test' 'success'
    New-FixtureCheckRun 'build-test' 'failure'
    $checkRuns | Where-Object { $_.name -ne 'build-test' }
  )
}
function New-FixtureCodexPlugin([string]$Name, [string]$PluginVersion, [string]$Root) {
  $plugin = [pscustomobject]@{
    pluginId = $Name + '@dod-guard-monorepo'
    name = $Name
    marketplaceName = 'dod-guard-monorepo'
    version = $PluginVersion
    enabled = $true
    installed = $true
  }
  if ($Root) {
    $marketplaceSource = [pscustomobject]@{ sourceType = 'git'; source = 'https://github.com/TychoHenzen/dod-guard.git' }
    $localSource = [pscustomobject]@{ source = 'local'; path = $Root }
    $plugin | Add-Member -NotePropertyName source -NotePropertyValue $localSource
    $plugin | Add-Member -NotePropertyName marketplaceSource -NotePropertyValue $marketplaceSource
  }
  $plugin
}
function New-FixtureClaudePlugin([string]$Name, [string]$PluginVersion, [string]$Root) {
  $plugin = [pscustomobject]@{ id = $Name + '@dod-guard'; version = $PluginVersion; enabled = $true }
  if ($Root) { $plugin | Add-Member -NotePropertyName installPath -NotePropertyValue $Root }
  $plugin
}
$codexPlugins = @(New-FixtureCodexPlugin 'dod-guard' $version $env:DOD_GUARD_FIXTURE_ROOT)
$claudePlugins = @(New-FixtureClaudePlugin 'dod-guard' $version $env:DOD_GUARD_FIXTURE_ROOT)
if ($releasedPlugin -ne 'dod-guard' -and $fixtureStage -ne 'plugin-missing') {
  $staleVersion = '0.8.8'
  $codexVersion = if ($fixtureStage -eq 'codex-stale') { $staleVersion } else { $releasedVersion }
  $claudeVersion = if ($fixtureStage -eq 'claude-stale') { $staleVersion } else { $releasedVersion }
  $codexPlugins += New-FixtureCodexPlugin $releasedPlugin $codexVersion $env:DOD_GUARD_FIXTURE_PLUGIN_ROOT
  $claudePlugins += New-FixtureClaudePlugin $releasedPlugin $claudeVersion $env:DOD_GUARD_FIXTURE_PLUGIN_ROOT
}
$codexRegistry = @{ installed = $codexPlugins } | ConvertTo-Json -Depth 10 -Compress
$claudeRegistry = ConvertTo-Json -InputObject $claudePlugins -Depth 10 -Compress
