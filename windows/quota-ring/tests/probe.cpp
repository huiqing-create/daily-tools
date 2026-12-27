#define UNICODE
#include <windows.h>
#include <stdio.h>
#include "../src/meter.h"
int main(int argc,char** argv){
    if(argc!=2)return 2;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    HWND window=(HWND)(UINT_PTR)strtoull(argv[1],nullptr,10);
    if(!IsWindow(window))return 2;
    if(FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED)))return 2;
    Meter m;RECT box{};Result q{};bool find=false;
    auto start=GetTickCount64();
    for(int i=0;i<5&&!find;++i){if(i)Sleep(200);find=m.sample(window,Mode::Auto,box,q);}
    printf("用量按钮=%d 状态=%d 周期=%d 几何=%ld,%ld,%ld,%ld 耗时=%llu ms HRESULT=%08lx 前台=%d\n",
        find,(int)q.state,(int)q.period,box.left,box.top,box.right,box.bottom,GetTickCount64()-start,m.hr,GetForegroundWindow()==window);
    if(find)for (int i=1;i<=2;i++){
        Result r{};bool ok=m.sample(window,(Mode)i,box,r);
        printf("周期 %d 可读=%d 与自动模式一致=%d\n",i,ok&&r.state==State::Visible,ok&&r.state==State::Visible&&r.percent==q.percent&&r.period==q.period);
    }
    m.close();CoUninitialize();return !find;
}
