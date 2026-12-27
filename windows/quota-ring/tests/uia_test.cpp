// 额外集成测试。只为自己创建的透明窗口设置辅助说明，不接触任何真实应用。
// 由主线程拥有原生按钮，工作线程通过系统 UI Automation 读取真实属性。
#define UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ole2.h>
#include <initguid.h>
#include <oleacc.h>
#include <stdio.h>
#include "../src/meter.h"
#include "../src/paint.h"

static HWND frame,button;
static IAccPropServices *svc;
static const wchar_t* notes[]={
    L"每周用量：剩余 95%",
    L"每周用量：剩余 0%",
    L"5-hour usage: 91% left. Weekly usage: 17% left",
    L"每周用量：已用 95%",
    L"每週用量：剩餘 100%"
};
static HRESULT set(int i){
    return svc->SetHwndPropStr(button,OBJID_CLIENT,CHILDID_SELF,PROPID_ACC_DESCRIPTION,notes[i]);
}
static LRESULT CALLBACK proc(HWND w,UINT msg,WPARAM wp,LPARAM lp){
    if(msg==WM_APP+10)return set((int)wp);
    if(msg==WM_APP+11){PostQuitMessage((int)wp);return 0;}
    return DefWindowProcW(w,msg,wp,lp);
}
static DWORD WINAPI check(void*){
    if(FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED))){
        PostMessageW(frame,WM_APP+11,2,0);return 2;
    }
    Meter m;RECT rect{};Result q{};
    int failed=0;
    for(int i=0;i<5;i++){
        auto start=GetTickCount64();
        if(FAILED((HRESULT)SendMessageW(frame,WM_APP+10,i,0))){failed++;break;}
        // 按产品 220 ms 定时器与 1450 ms 间隔的下一次复查时刻取样。
        if(i==1)Sleep(1540);
        bool ok=m.sample(frame,i==2?Mode::Five:Mode::Auto,rect,q);
        const int expected[]={95,0,91,-1,100};
        bool hit=ok&&(i==3?q.state==State::Missing:
            (q.state==State::Visible && q.percent==expected[i]));
        if(hit&&i!=3){Canvas img(20);hit=img.text(q.percent,RGB(247,248,250));}
        auto took=GetTickCount64()-start;
        if(i==1&&took>2000)hit=false;
        printf("模拟按钮样本 %d，读取=%d 状态=%d 结果=%d 耗时=%llu ms HRESULT=%08lx\n",
            i+1,ok,(int)q.state,hit,took,(unsigned long)m.hr);
        if(!hit)failed++;
    }
    m.close();CoUninitialize();PostMessageW(frame,WM_APP+11,failed,0);return 0;
}
int main(){
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if(FAILED(CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED)))return 2;
    WNDCLASSW c{};c.hInstance=GetModuleHandleW(nullptr);c.lpszClassName=L"QuotaRingOfflineProbe";c.lpfnWndProc=proc;
    if(!RegisterClassW(&c))return 2;
    frame=CreateWindowExW(WS_EX_NOACTIVATE|WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_TOOLWINDOW,
        c.lpszClassName,L"离线辅助功能测试",WS_POPUP,20,20,520,280,nullptr,nullptr,c.hInstance,nullptr);
    if(!frame||!SetLayeredWindowAttributes(frame,0,0,LWA_ALPHA))return 2;
    button=CreateWindowExW(0,L"BUTTON",L"用量",WS_CHILD|WS_VISIBLE|BS_PUSHBUTTON,120,240,36,36,frame,nullptr,c.hInstance,nullptr);
    if(!button||FAILED(CoCreateInstance(CLSID_AccPropServices,nullptr,CLSCTX_INPROC_SERVER,IID_IAccPropServices,(void**)&svc)))return 2;
    ShowWindow(frame,SW_SHOWNOACTIVATE);
    HANDLE task=CreateThread(nullptr,0,check,nullptr,0,nullptr);if(!task)return 2;
    MSG msg{};
    while(GetMessageW(&msg,nullptr,0,0)>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
    WaitForSingleObject(task,2000);CloseHandle(task);
    svc->ClearHwndProps(button,OBJID_CLIENT,CHILDID_SELF,&PROPID_ACC_DESCRIPTION,1);
    svc->Release();DestroyWindow(frame);CoUninitialize();
    return (int)msg.wParam;
}
