Set oShell = CreateObject("WScript.Shell")
Set oFSO = CreateObject("Scripting.FileSystemObject")

Dim repoPath
repoPath = "C:\Users\Momok\Desktop\marketing-as-art"

' Delete all git lock files
Dim lockFiles(5)
lockFiles(0) = repoPath & "\.git\index.lock"
lockFiles(1) = repoPath & "\.git\HEAD.lock"
lockFiles(2) = repoPath & "\.git\objects\maintenance.lock"
lockFiles(3) = repoPath & "\.git\index_temp"
lockFiles(4) = repoPath & "\.git\MERGE_HEAD"

Dim i
For i = 0 To 4
    If oFSO.FileExists(lockFiles(i)) Then
        oFSO.DeleteFile lockFiles(i), True
    End If
Next

Dim cmd
cmd = "powershell.exe -ExecutionPolicy Bypass -NoProfile -Command """ & _
    "Set-Location '" & repoPath & "'; " & _
    "git config user.email 'mmokhtarr@outlook.com'; " & _
    "git config user.name 'Mohamed Mokhtar'; " & _
    "git add Frontend/app/auth/signup/ecosystem-connect/page.tsx supabase_scheduled_posts.sql; " & _
    "git commit -m 'feat: ecosystem-connect Post/Schedule/Analyze UI + Supabase scheduled_posts migration'; " & _
    "git push origin main; " & _
    "Write-Host 'DONE'; " & _
    "$null = $Host.UI.RawUI.ReadKey('NoEcho,IncludeKeyDown')"""

oShell.Run cmd, 1, False
