Set shell = CreateObject("WScript.Shell")
ret = shell.Run("""C:\Program Files\Git\bin\bash.exe"" -c ""cd /c/Users/Momok/Desktop/marketing-as-art && git push origin main > /c/Users/Momok/Desktop/push_log2.txt 2>&1""", 0, True)
MsgBox "Git Bash push done! Return code: " & ret & Chr(13) & Chr(10) & "Check Desktop\push_log2.txt", 64, "MAA Push"
