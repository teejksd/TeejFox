static int live, lost;
static char bridgeKey[33];
static unsigned bridgeIP;
static int readBridge(const char *path){
 char file[120];unsigned a,b,c,d;
 snprintf(file,sizeof(file),"%sBRIDGE.TXT",path);
 FILE *in=fopen(file,"r");if(!in)return 0;
 int ok=fscanf(in,"%u.%u.%u.%u %32[0123456789abcdef]",&a,&b,&c,&d,bridgeKey)==5;
 fclose(in);
 if(!ok||strlen(bridgeKey)!=32||a>255||b>255||c>255||d>255)return 0;
 if(a!=10&&!(a==192&&b==168)&&!(a==172&&b>=16&&b<=31))return 0;
 bridgeIP=(a<<24)|(b<<16)|(c<<8)|d;
 return 1;
}
#ifndef HOST_TEST
#include <net/net.h>
static int sock=-1,network;
static void disconnectPC(void){
 if(sock>=0)netClose(sock);
 sock=-1;
}
static int waitSocket(int events,int ms){
 struct pollfd p={sock,events,0};
 return netPoll(&p,1,ms)>0 && (p.revents&events);
}
static void pull(plm_buffer_t *buf,void *data){
 unsigned char bytes[16384];
 int n=0;
 for(int i=0;i<50&&!exiting;i++){
 if(waitSocket(POLLIN,100)){n=netRecv(sock,bytes,sizeof(bytes),0);break;}
 sysUtilCheckCallback();
 }
 if(n>0)plm_buffer_write(buf,bytes,n);
 else {lost=1;plm_buffer_signal_end(buf);}
}
static plm_t *connectPC(void){
 if(!network)network=netInitialize()==0;
 if(!network)return NULL;
 sock=netSocket(AF_INET,SOCK_STREAM,0);
 if(sock<0)return NULL;
 struct sockaddr_in addr={0};
 addr.sin_len=sizeof(addr);addr.sin_family=AF_INET;
 addr.sin_port=18443;addr.sin_addr.s_addr=bridgeIP;
 int flag=1;
 if(netSetSockOpt(sock,SOL_SOCKET,SO_NBIO,&flag,sizeof(flag)))return NULL;
 if(netConnect(sock,(struct sockaddr*)&addr,sizeof(addr))<0&&!waitSocket(POLLOUT,3000))return NULL;
 if(netSend(sock,bridgeKey,32,0)!=32)return NULL;
 plm_buffer_t *buf=plm_buffer_create_with_capacity(256*1024);
 plm_buffer_set_load_callback(buf,pull,NULL);
 while(!lost&&plm_buffer_get_remaining(buf)<65536)pull(buf,NULL);
 if(lost){plm_buffer_destroy(buf);return NULL;}
 return plm_create_with_buffer(buf,1);
}
#else
static void disconnectPC(void){}
static plm_t *connectPC(void){return NULL;}
#endif
