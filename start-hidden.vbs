Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\claude\qwen\phone-transfer"
sh.Run "cmd /c node server.js >> server.log 2>&1", 0, False
