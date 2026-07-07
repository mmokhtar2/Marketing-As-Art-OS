Set oShell = CreateObject("WScript.Shell")
Set oFSO = CreateObject("Scripting.FileSystemObject")

Dim repoPath
repoPath = "C:\Users\Momok\Desktop\marketing-as-art"

' Delete all git lock files
Dim lockFiles(4)
lockFiles(0) = repoPath & "\.git\index.lock"
lockFiles(1) = repoPath & "\.git\HEAD.lock"
lockFiles(2) = repoPath & "\.git\objects\maintenance.lock"
lockFiles(3) = repoPath & "\.git\index_temp"

Dim i
For i = 0 To 3
    If oFSO.FileExists(lockFiles(i)) Then
        oFSO.DeleteFile lockFiles(i), True
    End If
Next

' Build and run the git commands via PowerShell
Dim cmd
cmd = "powershell.exe -ExecutionPolicy Bypass -NoProfile -Command """ & _
    "Set-Location '" & repoPath & "'; " & _
    "git config user.email 'mmokhtarr@outlook.com'; " & _
    "git config user.name 'Mohamed Mokhtar'; " & _
    "git add -A; " & _
    "git commit -m 'feat: Twitter OAuth 2.0 credentials, posting/scheduling/analytics endpoints, write scopes'; " & _
    "git push origin main; " & _
    "Write-Host 'DONE - press any key'; " & _
    "$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')"""

oShell.Run cmd, 1, False
