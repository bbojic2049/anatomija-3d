# Publishes the current commit: pushes the source to GitHub and the viewer to the gh-pages branch
# (the public site). Run from the project root after committing:
#   powershell -ExecutionPolicy Bypass -File publish.ps1
# Uses the GitHub CLI sign-in of the account named below, whichever account is active.
$account = 'bbojic2049'
$token = gh auth token --user $account
if (-not $token) { Write-Host "Not signed in to GitHub as $account. Run: gh auth login"; exit 1 }
$basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$token"))
$auth = "http.extraheader=AUTHORIZATION: basic $basic"

git -c $auth push origin main
if ($LASTEXITCODE) { exit 1 }
$sha = git subtree split --prefix viewer/public main
git -c $auth push origin "${sha}:refs/heads/gh-pages" --force
exit $LASTEXITCODE
