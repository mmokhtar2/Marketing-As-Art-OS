Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "C:\Users\Momok\Desktop\marketing-as-art"
ret = shell.Run("cmd /c git push origin main > C:\Users\Momok\Desktop\push_log.txt 2>&1", 0, True)
MsgBox "Git push done! Return code: " & ret & Chr(13) & Chr(10) & "Check C:\Users\Momok\Desktop\push_log.txt for details.", 64, "MAA Push"
