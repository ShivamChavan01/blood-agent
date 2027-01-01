go
key ctrl+j
sleep 1.5
shot 1term
click 640 760
sleep 0.2
xdotool type --delay 25 "echo hello-from-term"
sleep 0.4
shot 2typed
key Return
sleep 1
shot 3ran
say "printf '\\033[31mRED\\033[0m wide 日本\\n'"
key Return
sleep 0.8
shot 4color
bye
