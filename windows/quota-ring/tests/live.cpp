// 仅供独立实测。参数为桌面端主窗口句柄和 QuotaRing PID，均为十进制。
// 只移动和激活本程序的短暂小窗。圆心位图仅存在于内存中，不记录额度值。
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <dwmapi.h>
#include <stdio.h>
#include <stdlib.h>
#include "../src/meter.h"
#include "../src/paint.h"

static HWND app, ring, probe;
static DWORD toolPid;
static Meter meter;
static RECT circle{};
static POINT coveredInk{};
static COLORREF const fill = RGB(26,87,87);
static const int width=160, height=42;
static const UINT moveOnly=SWP_NOZORDER|SWP_NOACTIVATE;

static LRESULT CALLBACK paintProbe(HWND w,UINT msg,WPARAM wp,LPARAM lp) {
    if(msg==WM_PAINT){
        PAINTSTRUCT ps{};
        HDC dc=BeginPaint(w,&ps);
        RECT r{};GetClientRect(w,&r);
        SetDCBrushColor(dc,fill);
        FillRect(dc,&r,(HBRUSH)GetStockObject(DC_BRUSH));
        SetBkMode(dc,TRANSPARENT);SetTextColor(dc,RGB(243,252,252));
        SelectObject(dc,GetStockObject(DEFAULT_GUI_FONT));
        r.left=62;
        DrawTextW(dc,L"QuotaRing 测试",-1,&r,DT_SINGLELINE|DT_VCENTER);
        EndPaint(w,&ps);
        return 0;
    }
    return DefWindowProcW(w,msg,wp,lp);
}
static void pump(unsigned ms) {
    ULONGLONG until=GetTickCount64()+ms;
    do {
        MSG event{};
        while(PeekMessageW(&event,nullptr,0,0,PM_REMOVE)){
            TranslateMessage(&event);DispatchMessageW(&event);
        }
        Sleep(5);
    } while(GetTickCount64()<until);
}
static bool higher(HWND a,HWND b) {
    for(int n=0;n<2048&&b;n++){
        b=GetWindow(b,GW_HWNDPREV);
        if(b==a)return true;
    }
    return false;
}
static bool stillHere(){
    DWORD pid=0;
    return IsWindow(app)&&IsWindowVisible(app)&&!IsIconic(app)&&IsWindow(probe)
        &&GetWindowThreadProcessId(ring,&pid)&&pid==toolPid;
}
static bool belongsToHost(POINT p) {
    HWND hit=GetAncestor(WindowFromPoint(p),GA_ROOT);
    return hit==app||hit==ring;
}
struct Reading {
    bool focus, visible, aboveApp, underProbe, topmost, blocked, sampled;
    int matched, total;
};
// 仅比较高对比度字形内部像素，圆弧及锯齿边缘不计入。
static bool exposed(Reading& c) {
    RECT b{},r{};Result q{};
    if(!meter.sample(app,Mode::Week,b,q)||q.state!=State::Visible||q.period!=Mode::Week)return false;
    int cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
    int n=MulDiv(b.bottom-b.top,10,36),d=n*2;
    RECT area{cx-n,cy-n,cx+n,cy+n};
    if(n<5||n>64||!GetWindowRect(ring,&r)||!EqualRect(&area,&r)||!belongsToHost({cx,cy}))return false;
    HDC screen=GetDC(nullptr);
    if(!screen)return false;
    COLORREF bg=GetPixel(screen,cx-n-1,cy-n-1);
    Canvas actual(d),expected(d);
    bool captured=actual.old&&BitBlt(actual.dc,0,0,d,d,screen,cx-n,cy-n,SRCCOPY|CAPTUREBLT);
    ReleaseDC(nullptr,screen);GdiFlush();
    if(!captured||bg==CLR_INVALID||!expected.text(q.percent,bg))return false;
    int right=-1;
    for(int i=0;i<d*d;i++){
        if((expected.px[i]>>24)!=255)continue;
        int t=(expected.px[i]>>8)&255,v=(actual.px[i]>>8)&255;
        if(abs(t-GetGValue(bg))<65)continue;
        c.total++;c.matched+=abs(v-t)<18;
        if(i%d>n && (right<0 || i%d>right%d))right=i;
    }
    if(right<0||c.total==0||c.matched!=c.total)return false;
    circle=area;
    coveredInk={area.left+right%d,area.top+right/d};
    return true;
}
enum class Stage { Active, Inactive, Partial, Full };
static bool inspect(Stage phase,Reading& c){
    bool hidden=phase==Stage::Partial||phase==Stage::Full;
    HWND want=phase==Stage::Active?app:probe;
    c.focus=GetForegroundWindow()==want;
    c.visible=!!IsWindowVisible(ring);
    c.aboveApp=higher(ring,app);
    c.underProbe=!IsWindowVisible(probe)||higher(probe,ring);
    c.topmost=(GetWindowLongW(ring,GWL_EXSTYLE)&WS_EX_TOPMOST)!=0;
    if(!c.focus||c.topmost||c.visible==hidden)return false;
    if(!hidden){
        c.sampled=exposed(c);
        return c.sampled&&c.aboveApp&&c.underProbe&&GetForegroundWindow()==want;
    }
    POINT center{(circle.left+circle.right)/2,(circle.top+circle.bottom)/2};
    RECT r{},intersection{};
    if(!GetWindowRect(probe,&r)||!IntersectRect(&intersection,&r,&circle))return false;
    if(phase==Stage::Partial) {
        if(PtInRect(&r,center)||!belongsToHost(center)||!PtInRect(&r,coveredInk))return false;
    } else if(!EqualRect(&intersection,&circle))return false;
    if(GetAncestor(WindowFromPoint(coveredInk),GA_ROOT)!=probe||!higher(probe,app))return false;
    HDC dc=GetDC(nullptr);if(!dc)return false;
    COLORREF color=GetPixel(dc,coveredInk.x,coveredInk.y);ReleaseDC(nullptr,dc);
    c.blocked=color!=CLR_INVALID&&abs(GetRValue(color)-GetRValue(fill))<10
         &&abs(GetGValue(color)-GetGValue(fill))<10&&abs(GetBValue(color)-GetBValue(fill))<10;
    return c.blocked&&GetForegroundWindow()==want&&!IsWindowVisible(ring);
}
static bool verify(const char *name,Stage phase,unsigned firstDelay=120,unsigned wait=5200){
    ULONGLONG start=GetTickCount64();
    pump(firstDelay);
    Reading c{};bool ok=false;
    do{
        if(!stillHere())break;
        HWND fg=GetForegroundWindow();
        // 用户切到第三个程序时结束测试，绝不强制切回。
        if(fg&&fg!=app&&fg!=probe)break;
        c={};
        if(inspect(phase,c)){ok=true;break;}
        pump(65);
    }while(GetTickCount64()-start<wait);
    printf("%s ok=%d elapsed_ms=%llu focus=%d visible=%d above_host=%d under_probe=%d topmost=%d ",
        name,ok,GetTickCount64()-start,c.focus,c.visible,c.aboveApp,c.underProbe,c.topmost);
    if(phase==Stage::Partial||phase==Stage::Full)printf("blocked_ink=%d\n",c.blocked);
    else printf("matches=%d/%d\n",c.matched,c.total);
    fflush(stdout);
    return ok;
}
static bool move(int x,int y,int w=width,int h=height){
    if(GetForegroundWindow()!=probe)return false;
    return !!SetWindowPos(probe,nullptr,x,y,w,h,moveOnly);
}
static int trial(){
    if(GetForegroundWindow()!=app){puts("host-not-front");return 10;}
    if(!verify("initial",Stage::Active))return 11;
    HMONITOR screen=MonitorFromRect(&circle,MONITOR_DEFAULTTONULL);
    MONITORINFO info{};info.cbSize=sizeof info;
    if(!screen||!GetMonitorInfoW(screen,&info))return 12;
    const RECT& work=info.rcMonitor;
    int cx=(circle.left+circle.right)/2,cy=(circle.top+circle.bottom)/2;
    const int y=cy-height/2;
    int openX=circle.right+32;
    if(openX+width>work.right)openX=circle.left-width-32;
    if(openX<work.left||cx+1>=work.right||GetForegroundWindow()!=app)return 13;
    if(!SetWindowPos(probe,HWND_TOP,openX,y,width,height,SWP_SHOWWINDOW))return 14;
    if(GetForegroundWindow()==app)SetForegroundWindow(probe);
    UpdateWindow(probe);
    if(!verify("uncovered",Stage::Inactive)||!verify("uncovered_stable",Stage::Inactive,1660,2000))return 15;
    // 遮住数字的右侧笔画，特意让圆心仍露出，以识别单点判定的缺陷。
    if(!move(cx+1,y)||!verify("partial",Stage::Partial))return 16;
    if(!move(openX,y)||!verify("partial_recovered",Stage::Inactive))return 17;
    int h=circle.bottom-circle.top+10;
    if(h<height)h=height;
    if(!move(circle.left-4,cy-h/2,width,h)||!verify("full",Stage::Full))return 18;
    if(!move(openX,y)||!verify("full_recovered",Stage::Inactive)||!verify("recovered_stable",Stage::Inactive,1660,2000))return 19;
    ShowWindow(probe,SW_HIDE);
    if(!verify("returned",Stage::Active)||!verify("returned_stable",Stage::Active,1660,2000))return 20;
    return 0;
}
int main(int argc,char** argv){
    if(argc!=3)return 1;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    app=(HWND)(UINT_PTR)strtoull(argv[1],nullptr,10);
    toolPid=strtoul(argv[2],nullptr,10);
    ring=FindWindowW(L"QuotaRingControl10",L"QuotaRingDigits");
    if(!app||!ring||!toolPid)return 2;
    if(FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED)))return 3;
    WNDCLASSW wc{};wc.hInstance=GetModuleHandleW(nullptr);wc.lpfnWndProc=paintProbe;
    wc.lpszClassName=L"QuotaRingVisibilityProbe";wc.hCursor=LoadCursorW(nullptr,IDC_ARROW);
    if(!RegisterClassW(&wc)){CoUninitialize();return 4;}
    probe=CreateWindowExW(WS_EX_TOOLWINDOW,wc.lpszClassName,L"QuotaRing 窗口测试",WS_POPUP,
        0,0,width,height,nullptr,nullptr,wc.hInstance,nullptr);
    int code=probe?trial():5;
    if(probe&&IsWindow(probe))DestroyWindow(probe);
    meter.close();CoUninitialize();printf("result=%d\n",code);
    return code;
}
