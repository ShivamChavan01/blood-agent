cd ~/vs; rm -rf out res; mkdir out res; steal() { awk '/^cpu /{print $9}' /proc/stat; }
for i in 1 2 3; do for w in stock ours; do a=$(steal); bash one.sh $w $w$i > res/app-$w$i 2>&1; echo "steal $(( $(steal) - a ))" >> res/app-$w$i; sleep 3; done; done; echo app done > res/state
export PATH=$HOME/node26/bin:$PATH; cd ~/work-lead/core
for i in 1 2 3; do for w in stock ours; do a=$(steal); sh tools/compare.sh $w 10 > ~/vs/res/srv-$w$i 2>&1; echo "steal $(( $(steal) - a ))" >> ~/vs/res/srv-$w$i; sleep 3; done; done; echo all done > ~/vs/res/state
