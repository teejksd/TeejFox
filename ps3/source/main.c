#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <dirent.h>
#include <math.h>
#include <sys/stat.h>
#define PL_MPEG_IMPLEMENTATION
#include "pl_mpeg.h"
#include "font8x8_basic.h"

#ifndef HOST_TEST
#include <ppu-lv2.h>
#include <rsx/rsx.h>
#include <rsx/gcm_sys.h>
#include <sysutil/video.h>
#include <sysutil/sysutil.h>
#include <sys/systime.h>
#include <io/pad.h>
#include <audio/audio.h>
#include <malloc.h>
#include <unistd.h>
#define BASE "/dev_hdd0/game/TFOX00001/USRDIR/"
#else
#define BASE "assets/USRDIR/"
#endif
enum {W=960,H=540,MAX_ENTRIES=256};
typedef struct {char path[420],name[260]; int drive; double at; int star;} Title;
static Title list[MAX_ENTRIES];
static int count,sel,paused,exiting,dirty=1,failed,frameReady,audioOK;
static double length,overlay,now;
static plm_t *movie;
static uint32_t canvas[H][W],pixels[H][W];
static uint8_t logo[96*96*4];
static unsigned audioFrames,videoFrames;
static void box(int x,int y,int width,int height,uint32_t color){
 for(int j=y<0?0:y;j<y+height&&j<H;j++)
 for(int i=x<0?0:x;i<x+width&&i<W;i++)canvas[j][i]=color;
}
static void text(int x,int y,const char *str,int scale,uint32_t color,int max){
 while(*str&&max-->0){
  unsigned char c=*str++;
  if(c<32||c>126)c='?';
  for(int j=0;j<8;j++)for(int i=0;i<8;i++)
   if(font8x8_basic[c][j]&(1<<i))box(x+i*scale,y+j*scale,scale,scale,color);
  x+=scale*8;
 }
}
static void mark(int x,int y,int size){
 for(int j=0;j<size;j++)for(int i=0;i<size;i++){
 const uint8_t *p=&logo[4*((j*96/size)*96+i*96/size)];
 if(p[3]>110)canvas[y+j][x+i]=(p[0]<<16)|(p[1]<<8)|p[2];
 }
}
static unsigned hashkey(const char *s){
 unsigned k=2166136261u;while(*s)k=(k^(unsigned char)*s++)*16777619u;return k;
}
static void memory(Title *t,int save){
 char filename[150];snprintf(filename,sizeof(filename),BASE "watch-%08x.txt",hashkey(t->name));
 FILE *f=fopen(filename,save?"w":"r");if(!f)return;
 if(save)fprintf(f,"%u %d\n",(unsigned)t->at,t->star);
 else {unsigned at;int star;if(fscanf(f,"%u %d",&at,&star)==2&&at<86400){t->at=at;t->star=star;}}
 fclose(f);
}
static void add(const char *path,const char *name,int drive){
 if(count==MAX_ENTRIES||strlen(name)>255)return;
 Title *t=&list[count++];memset(t,0,sizeof(*t));t->drive=drive;
 snprintf(t->path,sizeof(t->path),"%s%s",path,name);
 snprintf(t->name,sizeof(t->name),"%s",name);
 char *dot=strrchr(t->name,'.');if(dot)*dot=0;
 memory(t,0);
}
static int compare(const void *a,const void *b){
 const Title *x=a,*y=b;
 if(x->star!=y->star)return y->star-x->star;
 return strcasecmp(x->name,y->name);
}
#include "live.h"
static void scan(void){
 bridgeIP=0;
 count=sel=failed=0;dirty=1;
 for(int i=0;i<8&&count<MAX_ENTRIES-1;i++){
 char path[80];snprintf(path,sizeof(path),"/dev_usb%03d/TEEJFOX/",i);
 if(!bridgeIP&&readBridge(path)){add("","PC Live",-2);list[count-1].star=2;list[count-1].at=0;}
 DIR *d=opendir(path);if(!d)continue;
 struct dirent *e;
 while(count<MAX_ENTRIES-1&&(e=readdir(d))){
 const char *ext=strrchr(e->d_name,'.');
 if(ext&&(!strcasecmp(ext,".mpg")||!strcasecmp(ext,".mpeg")))add(path,e->d_name,i);
 }
 closedir(d);
 }
 qsort(list,count,sizeof(Title),compare);
 add(BASE,"Afterglow.mpg",-1);
}
static void menu(void){
 box(0,0,W,H,0x0e0e16);mark(50,26,54);
 text(116,43,"Teej",3,0xf6f4fa,4);text(212,43,"Fox",3,0xff8040,3);
 text(646,48,bridgeIP?"PS3  /  LAN":"PS3  /  LOCAL",2,0xb8aebf,14);
 box(50,94,860,2,0x312739);
 int top=sel>4?sel-4:0;
 char temp[80];
 snprintf(temp,sizeof(temp),"LIBRARY   %d / %d",sel+1,count);text(52,118,temp,2,0xff8848,30);
 for(int i=top;i<top+6&&i<count;i++){
 int y=153+(i-top)*49;
 box(50,y,520,43,sel==i?0xff8446:0x211f2c);
 snprintf(temp,sizeof(temp),"%c %.26s",list[i].drive==-2?'>':list[i].star?'*':' ',list[i].name);
 text(61,y+14,temp,2,i==sel?0x170f15:0xededf5,29);
 if(list[i].at>1)text(534,y+14,">",2,i==sel?0x170f15:0xff8349,1);
 }
 box(594,149,316,291,0x221929);mark(703,168,96);
 Title *t=&list[sel];
 if(t->drive==-2)strcpy(temp,"PC BRIDGE");else if(t->drive<0)strcpy(temp,"BUILT-IN SAMPLE");else snprintf(temp,sizeof(temp),"USB %03d",t->drive);
 text(618,285,temp,2,0xff9756,17);
 if(t->drive==-2){text(618,320,failed?"Check PC bridge":"Live stream",2,0xffffff,17);text(618,350,"X Connect",2,0xada5be,17);}
 else if(failed){text(618,320,"Cannot play",2,0xffffff,16);text(618,349,"Use MPEG-1",2,0xffffff,16);}
 else if(t->at>1){snprintf(temp,sizeof(temp),"Resume %02d:%02d",(int)t->at/60,(int)t->at%60);text(618,320,temp,2,0xffffff,17);text(618,351,"Square: Restart",2,0xccc2d5,16);}
 else {text(618,320,"Ready to play",2,0xffffff,17);text(618,350,"USB / TEEJFOX",2,0xada5be,17);}
 text(618,399,"MPEG-1  /  MP2",2,0xaaa3b7,17);
 box(50,460,860,1,0x312739);
 text(51,480,"X Play   Triangle Star   Select Scan   Circle Exit",2,0xede8f2,53);
}

#ifndef HOST_TEST
static gcmContextData *ctx;
static uint32_t *fb[2];
static u16 sw,sh;
static int back;
static audioPortConfig cfg;
static u32 port;
static unsigned writeBlock,partial;
static float samples[512];
static double clockSec(void){
 u64 sec=0,ns=0;sysGetCurrentTime(&sec,&ns);return (double)sec+ns*1.e-9;
}
static int displayInit(void){
 videoState state;videoResolution r;videoConfiguration conf={0};
 void *host=memalign(1048576,32*1048576);
 if(!host)return 0;
 rsxInit(&ctx,1048576,32*1048576,host);
 if(!ctx||videoGetState(0,0,&state)||videoGetResolution(state.displayMode.resolution,&r))return 0;
 sw=r.width;sh=r.height;
 conf.resolution=state.displayMode.resolution;conf.format=VIDEO_BUFFER_FORMAT_XRGB;
 conf.pitch=sw*4;conf.aspect=state.displayMode.aspect;
 if(videoConfigure(0,&conf,NULL,0))return 0;
 gcmSetFlipMode(GCM_FLIP_VSYNC);
 for(int n=0;n<2;n++){
  u32 off;fb[n]=rsxMemalign(64,sw*sh*4);
  if(!fb[n]||rsxAddressToOffset(fb[n],&off)||gcmSetDisplayBuffer(n,off,sw*4,sw,sh))return 0;
  memset(fb[n],0,sw*sh*4);
 }
 gcmResetFlipStatus();
 return 1;
}
static void show(void){
 static int submitted;
 if(submitted){
  while(gcmGetFlipStatus()!=0)usleep(200);
  gcmResetFlipStatus();
 }
 uint32_t *dst=fb[back];unsigned step=(W<<16)/sw;
 for(int y=0;y<sh;y++){
  const uint32_t *src=canvas[y*H/sh];
  unsigned sx=0;
  for(int x=0;x<sw;x++,sx+=step)*dst++=src[sx>>16];
 }
 if(gcmSetFlip(ctx,back)==0){
 rsxFlushBuffer(ctx);gcmSetWaitFlip(ctx);back^=1;submitted=1;
 }else submitted=0;
}
static void startSound(void){
 audioPortParam params={0};
 params.numChannels=AUDIO_PORT_2CH;params.numBlocks=AUDIO_BLOCK_32;params.level=1.0f;
 if(audioInit())return;
 if(audioPortOpen(&params,&port)){audioQuit();return;}
 if(audioGetPortConfig(port,&cfg)||audioPortStart(port)){audioPortClose(port);audioQuit();return;}
 audioOK=1;
}
static unsigned playing(void){return (unsigned)*(volatile u64*)(uintptr_t)cfg.readIndex;}
static void flushSound(void){
 partial=0;
 if(audioOK)writeBlock=(playing()+3)%32;
}
static void shutdownEvent(u64 status,u64 param,void *data){
 if(status==SYSUTIL_EXIT_GAME)exiting=1;
 if(status==SYSUTIL_MENU_OPEN&&movie&&!live){paused=1;dirty=1;}
}
#else
static void flushSound(void){}
#endif
static void audio(plm_t *decoder,plm_samples_t *pcm,void *unused){
 audioFrames+=pcm->count;
#ifndef HOST_TEST
 if(!audioOK||paused)return;
 for(unsigned i=0;i<pcm->count*2;i++){
 samples[partial++]=pcm->interleaved[i];
 if(partial==512){
 unsigned ahead=(writeBlock+32-playing())%32;
 if(ahead<2||ahead>28)writeBlock=(playing()+3)%32;
 memcpy((float*)(uintptr_t)cfg.audioDataStart+writeBlock*512,samples,sizeof(samples));
 writeBlock=(writeBlock+1)%32;partial=0;
 }
 }
#endif
}
static int vw,vh;
static void video(plm_t *decoder,plm_frame_t *f,void *unused){
 if(!f||f->width>W||f->height>H||!f->width||!f->height)return;
 vw=f->width;vh=f->height;
#ifdef HOST_TEST
 plm_frame_to_bgra(f,(uint8_t*)pixels,4*W);
#else
 plm_frame_to_argb(f,(uint8_t*)pixels,4*W);
#endif
 videoFrames++;frameReady=1;dirty=1;
}
static void drawMovie(void){
 if(!frameReady)return;
 int w=W,h=H;
 if(vw*H<vh*W)w=vw*H/vh;else h=vh*W/vw;
 if(w<=0||h<=0)return;
 if(w<W||h<H)memset(canvas,0,sizeof(canvas));
 unsigned step=(vw<<16)/w;
 for(int y=0;y<h;y++){
 const uint32_t *src=pixels[y*vh/h];uint32_t *dst=canvas[(H-h)/2+y]+(W-w)/2;
 for(unsigned x=0;x<(unsigned)w;x++)dst[x]=src[(x*step)>>16];
 }
 if(paused||overlay>now){
 int t=(int)plm_get_time(movie),end=(int)length;
 char info[100];snprintf(info,sizeof(info),"%s  %02d:%02d / %02d:%02d    X Pause   < > Seek   O Back",paused?"PAUSED":"PLAY",t/60,t%60,end/60,end%60);
 if(live)strcpy(info,"PC LIVE    Control playback on PC    O Back");
 box(34,439,892,67,0x13131c);text(52,457,info,2,0xfff5ed,53);
 box(52,485,856,5,0x363343);if(end>0)box(52,485,856*(t>end?end:t)/end,5,0xff7e39);
 }
}
static void closeMovie(int ended){
 if(!movie)return;
 list[sel].at=ended?0:plm_get_time(movie);
 if(!live)memory(&list[sel],1);else disconnectPC();live=0;plm_destroy(movie);movie=NULL;dirty=1;frameReady=0;flushSound();
}
static void startMovie(int fresh){
 Title *t=list+sel;
 failed=1;dirty=1;paused=0;frameReady=0;vw=vh=0;
 live=t->drive==-2;lost=0;
 movie=live?connectPC():plm_create_with_filename(t->path);
 if(!movie){disconnectPC();live=0;return;}
 if(!plm_has_headers(movie)||plm_get_width(movie)>W||plm_get_height(movie)>H||!plm_get_width(movie)){
 plm_destroy(movie);movie=NULL;disconnectPC();live=0;return;
 }
 length=live?0:plm_get_duration(movie);if(!isfinite(length)||length<0||length>86400)length=0;
 plm_set_video_decode_callback(movie,video,NULL);
 if(audioOK&&plm_get_num_audio_streams(movie)&&plm_get_samplerate(movie)==48000){
 plm_set_audio_decode_callback(movie,audio,NULL);plm_set_audio_lead_time(movie,0.025);
 }else plm_set_audio_enabled(movie,0);
 flushSound();
 if(!fresh&&t->at>2&&t->at<length-2)plm_seek(movie,t->at,1);
 failed=0;overlay=now+3;
}
static void jump(int delta){
 double to=plm_get_time(movie)+delta;
 if(to<0)to=0;if(length>1&&to>length-1)to=length-1;
 flushSound();plm_seek(movie,to,1);overlay=now+2;dirty=1;
}
int main(void){
 FILE *icon=fopen(BASE "logo.rgba","rb");
 if(icon){fread(logo,1,sizeof(logo),icon);fclose(icon);}
 scan();
#ifdef HOST_TEST
 menu();FILE *out=fopen("menu.raw","wb");if(!out)return 2;
 fwrite(canvas,1,sizeof(canvas),out);fclose(out);
 audioOK=1;startMovie(1);if(!movie)return 3;
 for(int i=0;i<50;i++)plm_decode(movie,0.02);
 if(videoFrames<20||audioFrames<42000||length<13)return 4;
 jump(6);plm_decode(movie,0.05);drawMovie();
 printf("frames=%u stereo_samples=%u length=%.2f after_seek=%.2f\n",videoFrames,audioFrames,length,plm_get_time(movie));
 if(plm_get_time(movie)<6)return 5;
 plm_destroy(movie);return 0;
#else
 if(!displayInit())return 1;
 ioPadInit(7);sysUtilRegisterCallback(0,shutdownEvent,NULL);startSound();
 now=clockSec();double last=now,saveAt=now+15;
 box(0,0,W,H,0x0e0e16);mark(432,172,96);text(368,295,"Teej",4,0xffffff,4);text(496,295,"Fox",4,0xff8446,3);show();
 while(!exiting && clockSec()-last<1.0){sysUtilCheckCallback();usleep(10000);}
 last=clockSec();
 unsigned held=0;int controls=0;
 while(!exiting){
 sysUtilCheckCallback();now=clockSec();double elapsed=now-last;last=now;
 padInfo inf={0};ioPadGetInfo(&inf);
 unsigned pressed=0;
 for(int n=0;n<7;n++)if(inf.status[n]){
 padData p={0};ioPadGetData(n,&p);if(p.len<=0)continue;
 unsigned bits=p.BTN_UP|(p.BTN_DOWN<<1)|(p.BTN_CROSS<<2)|(p.BTN_CIRCLE<<3)|(p.BTN_TRIANGLE<<4)|(p.BTN_SELECT<<5)|(p.BTN_SQUARE<<6)|(p.BTN_LEFT<<7)|(p.BTN_RIGHT<<8)|(p.BTN_START<<9);
 pressed=bits&~held;held=bits;break;
 }
 if(!movie){
 if(pressed){dirty=1;failed=0;}
 if(pressed&1)sel=(sel+count-1)%count;
 if(pressed&2)sel=(sel+1)%count;
 if((pressed&16)&&list[sel].drive!=-2){list[sel].star^=1;memory(list+sel,1);}
 if(pressed&32)scan();
 if(pressed&8)break;
 if(pressed&(4|64|512)){if(list[sel].drive==-2){text(618,350,"Connecting...",2,0xff8846,16);show();}
 startMovie(pressed&64);last=clockSec();overlay=last+3;}
 if(!movie&&dirty){menu();show();dirty=0;}
 }else{
 if(pressed&8){closeMovie(0);continue;}
 if(!live&&(pressed&(4|512))){paused=!paused;flushSound();dirty=1;}
 if(!live&&(pressed&128))jump(-10);
 if(!live&&(pressed&256))jump(10);
 if(pressed)overlay=now+2;
 if(!paused&&elapsed>0)plm_decode(movie,elapsed>0.1?0.1:elapsed);
 if(lost||plm_has_ended(movie)){closeMovie(1);continue;}
 if(!live&&now>saveAt){list[sel].at=plm_get_time(movie);memory(list+sel,1);saveAt=now+15;}
 if(controls!=(paused||overlay>now)){dirty=1;controls=paused||overlay>now;}
 if(dirty&&frameReady){drawMovie();show();dirty=0;}
 }
 usleep(1500);
 }
 closeMovie(0);if(audioOK){audioPortStop(port);audioPortClose(port);audioQuit();}
 if(network)netDeinitialize();
 ioPadEnd();rsxFinish(ctx,0);return 0;
#endif
}


