Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = "C:\Users\Momok\Desktop\marketing-as-art"
ret = shell.Run("cmd /c push_with_key.bat > C:\Users\Momok\Desktop\push_key_log.txt 2>&1", 0, True)
MsgBox "Done! Return code: " & ret & Chr(13) & Chr(10) & "See Desktop\push_key_log.txt", 64, "MAA Push"
