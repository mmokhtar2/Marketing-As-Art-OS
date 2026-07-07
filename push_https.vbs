Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "C:\Users\Momok\Desktop\marketing-as-art"

' Switch to HTTPS remote temporarily
shell.Run "cmd /c git remote set-url origin https://github.com/mmokhtar2/Marketing-As-Art-OS.git", 0, True

' Try push with HTTPS (uses Windows Credential Manager)
ret = shell.Run("cmd /c git push origin main > C:\Users\Momok\Desktop\push_https_log.txt 2>&1", 0, True)

' Read result
Set fso = CreateObject("Scripting.FileSystemObject")
If fso.FileExists("C:\Users\Momok\Desktop\push_https_log.txt") Then
    Set f = fso.OpenTextFile("C:\Users\Momok\Desktop\push_https_log.txt", 1)
    result = f.ReadAll
    f.Close
Else
    result = "(no log file)"
End If

MsgBox "HTTPS Push done! Code: " & ret & Chr(13) & Chr(10) & Chr(13) & Chr(10) & result, 64, "MAA HTTPS Push"
