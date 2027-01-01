// Watches a rectangle of the screen and times what happens on it, the same way for any program.
// eye type X Y W H N         : presses N keys, one at a time, and times each until the rectangle changes
// eye scroll X Y W H MS UP   : turns the wheel over the middle of it for MS, counts the different pictures shown
// eye settle X Y W H QUIET [CX CY] : (clicks CX CY, then) times until the rectangle last changed before QUIET ms of rest
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/extensions/XShm.h>
#include <X11/keysym.h>
#include <sys/ipc.h>
#include <sys/shm.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>
extern int XTestFakeKeyEvent(Display*,unsigned,int,unsigned long);
extern int XTestFakeButtonEvent(Display*,unsigned,int,unsigned long);
extern int XTestFakeMotionEvent(Display*,int,int,int,unsigned long);
static Display*d;static XImage*im;static XShmSegmentInfo si;static int X,Y,W,H;
static double now(void){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec*1e3+t.tv_nsec/1e6;}
static void nap(double ms){struct timespec t={(time_t)(ms/1000),(long)((ms-1000*(long)(ms/1000))*1e6)};nanosleep(&t,0);}
static uint64_t look(void){XShmGetImage(d,DefaultRootWindow(d),im,X,Y,AllPlanes);uint64_t h=1469598103934665603ull;for(int y=0;y<H;y++){uint64_t*p=(uint64_t*)(im->data+y*im->bytes_per_line);for(int i=0;i<W/2;i++)h=(h^p[i])*1099511628211ull,h^=h>>29;}return h;}
static int cmp(const void*a,const void*b){double x=*(double*)a,y=*(double*)b;return x<y?-1:x>y;}
int main(int c,char**v){d=XOpenDisplay(0);char*m=v[1];X=atoi(v[2]);Y=atoi(v[3]);W=atoi(v[4])&~1;H=atoi(v[5]);
 int s=DefaultScreen(d);im=XShmCreateImage(d,DefaultVisual(d,s),DefaultDepth(d,s),ZPixmap,0,&si,W,H);si.shmid=shmget(IPC_PRIVATE,im->bytes_per_line*H,IPC_CREAT|0600);si.shmaddr=im->data=shmat(si.shmid,0,0);si.readOnly=0;XShmAttach(d,&si);XSync(d,0);shmctl(si.shmid,IPC_RMID,0);
 if(!strcmp(m,"type")){int n=atoi(v[6]);double*r=malloc(n*8);int lost=0,got=0;for(int i=0;i<n;i++){uint64_t h=look();double since=now(),dead=since+1500;while(now()-since<70&&now()<dead){nap(2);uint64_t g=look();if(g!=h)h=g,since=now();}
   KeyCode k=XKeysymToKeycode(d,i%8==7?XK_space:XK_a+i%26);double t=now();XTestFakeKeyEvent(d,k,1,0);XTestFakeKeyEvent(d,k,0,0);XFlush(d);
   while(look()==h&&now()-t<2000)nap(.3);double e=now()-t;if(e>=2000)lost++;else r[got++]=e;}
  qsort(r,got,8,cmp);printf("type keys %d lost %d median %.1f p95 %.1f worst %.1f ms\n",n,lost,got?r[got/2]:0,got?r[got*95/100]:0,got?r[got-1]:0);}
 if(!strcmp(m,"scroll")){double ms=atof(v[6]);int b=atoi(v[7])?4:5;XTestFakeMotionEvent(d,-1,X+W/2,Y+H/2,0);XSync(d,0);nap(300);uint64_t h=look();double t0=now(),next=t0,first=0,last=t0,gap=0;int frames=0,sent=0;
  while(now()-t0<ms){if(now()>=next){for(int k=getenv("TICKS")?atoi(getenv("TICKS")):1;k>0;k--){XTestFakeButtonEvent(d,b,1,0);XTestFakeButtonEvent(d,b,0,0);}XFlush(d);sent++;next+=16;}uint64_t g=look();if(g!=h){h=g;double t=now();if(!frames)first=t-t0;else if(t-last>gap)gap=t-last;last=t;frames++;}nap(.5);}
  printf("scroll wheel %d pictures %d in %.0f ms = %.0f per second, first after %.1f ms, longest gap %.0f ms\n",sent,frames,ms,frames*1000/ms,first,gap);}
 if(!strcmp(m,"settle")){double q=atof(v[6]);uint64_t h=look();double t0=now(),last=t0,first=0;if(c>8){XTestFakeMotionEvent(d,-1,atoi(v[7]),atoi(v[8]),0);XSync(d,0);nap(250);h=look();t0=last=now();XTestFakeButtonEvent(d,1,1,0);XTestFakeButtonEvent(d,1,0,0);XFlush(d);}
  int n=0;while(now()-last<q&&now()-t0<30000){uint64_t g=look();if(g!=h){h=g;last=now();if(!n)first=last-t0;n++;}nap(.5);}printf("settle first %.1f last %.1f ms, pictures %d\n",first,last-t0,n);}
 return 0;}
