// 离线状态回归。以真实消息循环、真实菜单项和临时配置运行，
// 替换客户端、前台窗口、用户选择、绘制与托盘外部交互，绝不调用真实宿主。
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ole2.h>
#include <stdio.h>
#include "../src/support.h"
#include "../src/meter.h"
#include "../src/paint.h"
#include "../src/window.h"
#include "../src/startup.h"
static bool stubStartup=false,blocked=false;

static int tests=0,failed=0;
static void check(bool ok,const char* label){
    ++tests;
    if(!ok){++failed;printf("失败 %s\n",label);}
}
static bool started=false,front=true,open=true,shown=true;
static const wchar_t* raw=L"每周用量：剩余 95%";
static const wchar_t* planHint=nullptr;
static int reads=0,alertCount=0,add=0,removeCount=0;
static DWORD menuEntry=0;
static RECT bounds{0,0,1280,800};
static HWND stubWindow=(HWND)(UINT_PTR)7;
static HANDLE stopSignal;
static HWND foreground(){return front?stubWindow:nullptr;}
static BOOL rect(HWND,RECT* r){*r=bounds;return TRUE;}
static DWORD findPid(){return started?123:0;}
static bool owner(HWND w,DWORD pid){return w==stubWindow&&pid==123;}
static int popup(HWND,const wchar_t*,UINT=0){++alertCount;return IDOK;}
static BOOL trayStub(DWORD what,PNOTIFYICONDATAW){
    if(what==NIM_ADD)++add;
    if(what==NIM_DELETE)++removeCount;
    return TRUE;
}
static int selectItem(HMENU h,UINT,int,int,HWND,void*){
    check(GetMenuItemCount(h)>=8,"托盘菜单完整");
    return menuEntry;
}
struct LocalMeter {
    HRESULT hr=S_OK;
    void close(){} void forget(){}
    bool sample(HWND,Mode m,RECT& box,Result& result){
        ++reads;
        if(!shown)return false;
        box={284,760,320,796};
        result=parseQuota(m,raw,planHint,nullptr);
        return true;
    }
};
struct LocalBadge {
    HWND hwnd=nullptr;
    bool shown=false;
    bool covered=false;
    int repairs=0;
    bool clearButton(HWND,RECT){return !blocked;}
    bool ensureOrder(HWND){
        if(blocked)return false;
        if(covered){++repairs;covered=false;}
        return shown;
    }
    int value=-1,shift=0;
    void hide(){shown=false;}
    bool paint(HWND,RECT,int n){if(blocked)return false;shown=true;value=n;return true;}
    bool move(int dx,int){shift+=dx;return shown;}
};
static VOID CALLBACK scenarios(HWND,UINT,UINT_PTR,DWORD);
static HANDLE eventStub(){SetLastError(0);return CreateEventW(nullptr,FALSE,FALSE,nullptr);}
static HANDLE openStub(){
    stopSignal=CreateEventW(nullptr,TRUE,FALSE,nullptr);

    return stopSignal;
}

#define WinMain sessionMain
#define pickWindow(pid,w) (open?stubWindow:nullptr)
#define eligibleWindow(w,pid) (open&&owner(w,pid))
#define startupEnabled() stubStartup
#define setStartup(v) ((stubStartup=(v)),true)
#define Meter LocalMeter
#define Badge LocalBadge
#define GetForegroundWindow foreground
#define hostPid owner
#define SetForegroundWindow(w) TRUE
#define IsWindowVisible(w) open
#define IsIconic(w) FALSE
#define GetWindowRect rect
#define MonitorFromWindow(w,k) ((HMONITOR)(UINT_PTR)1)
#define TrackPopupMenuEx selectItem
#define Shell_NotifyIconW trayStub
#define prompt popup
#define findHost findPid
#define isDesktop(h) true
#define OpenProcess(...) openStub()
#define CreateEventW(...) eventStub()
#define SetWinEventHook(...) ((HWINEVENTHOOK)nullptr)
#include "../src/main.cpp"
#undef WinMain

static void runTick(){due=0;tick();}
static void command(int v){menuEntry=v;menu();}
static VOID CALLBACK scenarios(HWND,UINT,UINT_PTR id,DWORD){
    KillTimer(nullptr,id);
    if(!started){
        check(!client&&!badge.shown&&reads==0&&interval==4000&&statusCode==Standby,"未发现客户端时静默待命");
        started=true;tick();
        check(client&&badge.shown&&badge.value==95&&interval==220,"待命后自动附加");
        started=false;SetEvent(stopSignal);tick();
        check(!client&&!target&&!badge.shown&&statusCode==Standby,"进程退出后清理图层并待命");
        started=true;raw=L"每周用量：剩余 84%";tick();
        check(client&&badge.shown&&badge.value==84&&statusCode==Attached,"第二次打开重新定位且不沿用旧读数");
        PostMessageW(mainWindow,WM_CLOSE,0,0);return;
    }
    check(badge.shown&&badge.value==95&&statusCode==Attached,"进入前台，第一次读取单周");
    {int count=reads;badge.covered=true;due=GetTickCount64()+1000;tick();
     check(badge.shown&&!badge.covered&&badge.repairs==1&&reads==count,"读数不变时单独纠正图层前后顺序");}
    check(wcsstr(tray.szTip,L"每周额度剩余 95%")!=nullptr,"托盘读数与汉字");
    check(GetFileAttributesW(L"QuotaRing.ini")==INVALID_FILE_ATTRIBUTES,"默认无配置");
    check(GetFileAttributesW(L"QuotaRing.log")==INVALID_FILE_ATTRIBUTES,"默认无日志");
    int before=reads;front=false;tick();tick();
    check(badge.shown&&reads==before,"失焦保持可见，不重复读数");
    raw=L"每周用量：剩余 94%";runTick();
    check(badge.shown&&badge.value==94,"后台读数更新");
    blocked=true;tick();
    check(!badge.shown&&statusCode==Obscured,"遮挡隐藏");
    before=reads;tick();check(reads==before&&!badge.shown,"遮挡时不高频重复读取");
    blocked=false;raw=L"每周用量：剩余 93%";tick();
    check(badge.shown&&badge.value==93&&!front,"移开遮挡不需要恢复焦点，重新读取");
    command(startupId);check(stubStartup,"启动项菜单开启");
    command(startupId);check(!stubStartup,"启动项菜单关闭");
    front=true;tick();
    check(badge.shown,"回到前台");
    open=false;tick();check(!badge.shown,"最小化隐藏");
    open=true;tick();
    stubWindow=(HWND)(UINT_PTR)8;raw=L"每周用量：剩余 34%";tick();
    check(badge.shown&&badge.value==34,"新的前台窗口重新取值");
    OffsetRect(&bounds,12,0);tick();
    check(badge.shown&&badge.shift==12,"窗口平移");
    OffsetRect(&bounds,200,0);tick();
    check(!badge.shown,"大幅移动隐藏");runTick();
    bounds.right+=100;tick();check(!badge.shown,"缩放隐藏");runTick();
    shown=false;
    for(int i=0;i<11;i++)runTick();
    check(!badge.shown&&statusCode==Unsupported&&due>=GetTickCount64()+4000,"侧栏丢失、退避与兼容提示");
    command(retryId);shown=true;tick();check(badge.shown&&errors==0,"重新检测恢复");
    raw=L"5 小时用量：剩余 13%。每周用量：剩余 97%。";
    runTick();check(!badge.shown&&statusCode==Ambiguous,"双周期未知不展示");
    asked=true;
    planHint=L"Plus";runTick();check(badge.shown&&badge.value==13,"Plus");
    planHint=L"Pro";runTick();check(badge.shown&&badge.value==97,"Pro");
    planHint=nullptr;
    command(fiveId);runTick();check(badge.shown&&badge.value==13,"菜单切五小时");
    mode=Mode::Auto;loadMode();check(mode==Mode::Five,"从 INI 恢复选择");
    raw=L"每周用量：剩余 63%";runTick();
    check(!badge.shown&&statusCode==Unavailable,"缺目标值不借用");
    command(weekId);runTick();check(badge.shown&&badge.value==63,"菜单切每周");
    command(autoId);runTick();check(mode==Mode::Auto&&badge.shown,"还原自动");
    raw=L"每周用量：剩余 63%。每周用量：剩余 99%";runTick();
    check(statusCode==Conflict&&!badge.shown,"冲突清除");
    raw=L"每周用量：剩余 0%";runTick();check(badge.value==0&&badge.shown,"恢复零值");
    command(logId);check(logging,"开启诊断");
    command(retryId);runTick();
    command(logId);check(!logging,"关闭诊断");
    check(GetFileAttributesW(L"QuotaRing.log")!=INVALID_FILE_ATTRIBUTES,"手动创建日志");
    choose(Mode::Week,false);mode=Mode::Auto;loadMode();check(mode==Mode::Auto,"临时选择不写盘");
    check(alertCount==0,"未显示额外错误框");
    started=false;SetEvent(stopSignal);tick();
    check(!badge.shown&&statusCode==Standby&&interval==4000,"关闭后停止读取");
    command(quitId);
}
int main(int argc,char**argv){
    // 临时工作目录由测试程序专用，禁止读写用户的配置或日志。
    wchar_t here[MAX_PATH*2]{};
    if(!GetModuleFileNameW(nullptr,here,ARRAYSIZE(here)))return 2;
    auto slash=wcsrchr(here,L'\\');
    if(!slash)return 2;
    *slash=0;
    if(!SetCurrentDirectoryW(here)||GetFileAttributesW(L"QuotaRing.ini")!=INVALID_FILE_ATTRIBUTES||
       GetFileAttributesW(L"QuotaRing.log")!=INVALID_FILE_ATTRIBUTES){
        fprintf(stderr,"请在全新空目录里运行会话测试。\n");return 2;
    }
    SetTimer(nullptr,0,50,scenarios);
    if(argc==2&&strcmp(argv[1],"absent")==0){
        int rc=sessionMain(GetModuleHandleW(nullptr),nullptr,nullptr,0);
        check(!rc&&!alertCount&&add==1&&removeCount==1,"无客户端时无弹窗，退出清理");
    } else {
        started=true;
        int rc=sessionMain(GetModuleHandleW(nullptr),nullptr,nullptr,0);
        check(!rc&&add==1&&removeCount==1&&!badge.shown,"用户退出工具后结束并清理");
    }
    printf("会话回归共 %d 项，失败 %d 项。\n",tests,failed);return failed!=0;
}
