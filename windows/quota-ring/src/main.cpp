// QuotaRing 1.1 · 仅附加已打开的桌面客户端
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ole2.h>
#include <stdio.h>
#include "support.h"
#include "meter.h"
#include "paint.h"
#include "window.h"
#include "startup.h"

static HINSTANCE instance;
static HWND mainWindow,picker;
static HFONT pickerFont;
static DWORD host;
static HANDLE client,refreshEvent;
static NOTIFYICONDATAW tray{};
static UINT taskbarCreated;
static bool asked=false;
static Badge badge;
static Meter meter;
static HWND target=nullptr;
static RECT lastBox{},lastRing{};
static HWINEVENTHOOK moveHook=nullptr;
static bool trayReady=false;
static UINT interval=0;
static void cadence(UINT ms){
    if(interval!=ms&&SetTimer(mainWindow,1,ms,nullptr))interval=ms;
}
static void addTray(){
    trayReady=!!Shell_NotifyIconW(NIM_ADD,&tray);
    if(!trayReady)trayReady=!!Shell_NotifyIconW(NIM_MODIFY,&tray);
}
static HMONITOR monitor;
static DWORD errors=0;
static ULONGLONG due=0;
static bool startupComplete=false;
static unsigned statusCode=999;
enum Status : unsigned { Standby, Background, Searching, Unavailable, Conflict, Ambiguous, Attached, Unsupported, Obscured };
static const wchar_t* labels[]={L"待命，等待打开 ChatGPT",L"等待客户端窗口可见",L"等待用量圆环",L"目标周期暂无数据",L"读数或套餐冲突",
    L"请选择显示周期",L"已附加",L"未找到兼容的用量圆环",L"等待圆环可见"};
static void status(Status s,const Result* result=nullptr){
    wchar_t text[128];
    if(s==Attached && result)StringCchPrintfW(text,128,L"QuotaRing · %s额度剩余 %d%%",
        result->period==Mode::Five?L"5 小时":L"每周",result->percent);
    else StringCchPrintfW(text,128,L"QuotaRing · %s",labels[s]);
    if(statusCode!=s){diagnostic(labels[s],meter.hr);statusCode=s;}
    if(lstrcmpW(text,tray.szTip)){
        StringCchCopyW(tray.szTip,128,text);
        Shell_NotifyIconW(NIM_MODIFY,&tray);
    }
}
static void clearTarget(){
    target=nullptr;lastRing={};meter.forget();badge.hide();due=0;errors=0;
}
static void refresh(bool hard){
    clearTarget();
    if(hard){meter.close();diagnostic(L"重新检测");}
    PostMessageW(mainWindow,poke,0,0);
}
static void choose(Mode next,bool remember){
    mode=next;
    if(picker)DestroyWindow(picker);
    if(remember&&!saveMode(next))
        prompt(mainWindow,L"无法写入同目录的 QuotaRing.ini。所选模式本次仍然有效。",MB_ICONWARNING);
    refresh(false);
}
static LRESULT CALLBACK pickerProc(HWND w,UINT msg,WPARAM wp,LPARAM lp){
    if(msg==WM_COMMAND){
        int id=LOWORD(wp);
        if(id==fiveId||id==weekId){
            choose(id==fiveId?Mode::Five:Mode::Week,IsDlgButtonChecked(w,120)==BST_CHECKED);return 0;
        }
        if(id==IDCANCEL){DestroyWindow(w);return 0;}
    }
    if(msg==WM_NCDESTROY){picker=nullptr;DeleteObject(pickerFont);pickerFont=nullptr;}
    return DefWindowProcW(w,msg,wp,lp);
}
static void pick(){
    if(picker||mode!=Mode::Auto||statusCode!=Ambiguous||!hostPid(GetForegroundWindow(),host))return;
    asked=true;
    int dpi=GetDpiForWindow(target);if(!dpi)dpi=96;
    auto px=[=](int x){return MulDiv(x,dpi,96);};
    RECT owner{},box{0,0,px(372),px(164)};GetWindowRect(target,&owner);
    DWORD style=WS_POPUP|WS_CAPTION|WS_SYSMENU;
    AdjustWindowRectExForDpi(&box,style,FALSE,WS_EX_TOOLWINDOW,dpi);
    int wide=box.right-box.left, high=box.bottom-box.top;
    picker=CreateWindowExW(WS_EX_TOOLWINDOW,L"QuotaRingChoice",L"QuotaRing · 显示周期",style,
        (owner.right+owner.left-wide)/2,(owner.bottom+owner.top-high)/2,wide,high,mainWindow,nullptr,instance,nullptr);
    if(!picker)return;
    pickerFont=CreateFontW(-px(15),0,0,0,FW_NORMAL,0,0,0,DEFAULT_CHARSET,0,0,0,0,L"Microsoft YaHei UI");
    auto control=[&](const wchar_t* cl,const wchar_t* text,int x,int y,int width,int height,DWORD extra,int id){
        HWND child=CreateWindowExW(0,cl,text,WS_CHILD|WS_VISIBLE|extra,px(x),px(y),px(width),px(height),
            picker,(HMENU)(INT_PTR)id,instance,nullptr);
        SendMessageW(child,WM_SETFONT,(WPARAM)pickerFont,TRUE);
    };
    control(L"STATIC",L"检测到两个额度周期，无法确认套餐。\n请选择显示周期，或关闭此窗口保留原图标。",18,14,340,50,0,0);
    control(L"BUTTON",L"记住我的选择",18,69,310,26,WS_TABSTOP|BS_AUTOCHECKBOX,120);
    CheckDlgButton(picker,120,BST_CHECKED);
    control(L"BUTTON",L"Plus · 5 小时",18,108,160,36,WS_TABSTOP|BS_PUSHBUTTON,fiveId);
    control(L"BUTTON",L"Pro · 每周",194,108,160,36,WS_TABSTOP|BS_PUSHBUTTON,weekId);
    ShowWindow(picker,SW_SHOW);
}
static void menu(){
    HMENU h=CreatePopupMenu();
    if(!h)return;
    AppendMenuW(h,MF_GRAYED,0,tray.szTip);
    AppendMenuW(h,MF_SEPARATOR,0,nullptr);
    AppendMenuW(h,MF_STRING,autoId,L"自动识别");
    AppendMenuW(h,MF_STRING,fiveId,L"5 小时额度");
    AppendMenuW(h,MF_STRING,weekId,L"每周额度");
    CheckMenuRadioItem(h,autoId,weekId,autoId+(int)mode,MF_BYCOMMAND);
    AppendMenuW(h,MF_SEPARATOR,0,nullptr);
    AppendMenuW(h,MF_STRING,retryId,L"重新检测");
    AppendMenuW(h,MF_STRING|(logging?MF_CHECKED:0),logId,L"诊断日志");
    bool enabled=startupEnabled();
    AppendMenuW(h,MF_STRING|(enabled?MF_CHECKED:0),startupId,L"登录 Windows 后自动待命");
    AppendMenuW(h,MF_STRING,quitId,L"退出工具");
    POINT pt;GetCursorPos(&pt);SetForegroundWindow(mainWindow);
    int id=TrackPopupMenuEx(h,TPM_RIGHTBUTTON|TPM_RETURNCMD|TPM_NONOTIFY,pt.x,pt.y,mainWindow,nullptr);
    DestroyMenu(h);PostMessageW(mainWindow,WM_NULL,0,0);
    if(id>=autoId&&id<=weekId)choose((Mode)(id-autoId),true);
    else if(id==retryId)refresh(true);
    else if(id==startupId){
        if(!setStartup(!enabled))prompt(mainWindow,L"未能修改启动项。请检查当前用户的启动文件夹是否可写，是否已有指向其他文件的 QuotaRing.lnk。",MB_ICONWARNING);
    }
    else if(id==quitId)PostMessageW(mainWindow,WM_CLOSE,0,0);
    else if(id==logId){
        logging=!logging;
        if(logging&&!diagnostic(L"手动开启诊断")){logging=false;prompt(mainWindow,L"同目录日志不可写，诊断未开启。",MB_ICONWARNING);}
    }
}
static void CALLBACK changed(HWINEVENTHOOK,DWORD,HWND,LONG,LONG,DWORD,DWORD);
static void detach(){
    clearTarget();meter.close();
    if(picker)DestroyWindow(picker);
    if(moveHook){UnhookWinEvent(moveHook);moveHook=nullptr;}
    if(client){CloseHandle(client);client=nullptr;}
    host=0;asked=false;mode=Mode::Auto;loadMode();
}
static bool connectClient(){
    // 不创建或激活客户端进程。只保留用于等待退出和核验身份的句柄。
    DWORD pid=findHost();
    if(!pid)return false;
    HANDLE h=OpenProcess(SYNCHRONIZE|PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid);
    if(!h)return false;
    if(!isDesktop(h)||WaitForSingleObject(h,0)!=WAIT_TIMEOUT){CloseHandle(h);return false;}
    host=pid;client=h;
    moveHook=SetWinEventHook(EVENT_OBJECT_LOCATIONCHANGE,EVENT_OBJECT_LOCATIONCHANGE,
        nullptr,changed,host,0,WINEVENT_OUTOFCONTEXT);
    return true;
}
static void tick(){
    if(!trayReady)addTray();
    if(client&&WaitForSingleObject(client,0)!=WAIT_TIMEOUT)detach();
    if(!client&&!connectClient()){
        status(Standby);cadence(4000);return;
    }
    HWND w=pickWindow(host,target);
    RECT box{};
    if(!w||!GetWindowRect(w,&box)){
        if(target)clearTarget();
        if(!picker)status(Background);
        cadence(1200);return;
    }
    cadence(220);
    ULONGLONG now=GetTickCount64();
    auto screen=MonitorFromWindow(w,MONITOR_DEFAULTTONEAREST);
    if(w!=target||monitor!=screen){
        clearTarget();target=w;lastBox=box;monitor=screen;
    } else if(!EqualRect(&box,&lastBox)){
        int dx=box.left-lastBox.left,dy=box.top-lastBox.top;
        if(box.right-lastBox.right!=dx||box.bottom-lastBox.bottom!=dy||
            abs(dx)>128||abs(dy)>128||!badge.move(dx,dy))badge.hide();
        lastBox=box;lastRing={};due=now+70;
    }
    // 遮挡时不必反复读取客户端。露出后尽快重新核验读数及位置。
    if(statusCode==Obscured&&lastRing.right>lastRing.left&&now<due&&badge.clearButton(w,lastRing))due=0;
    if(now<due){
        if(badge.shown&&!badge.ensureOrder(w)){
            badge.hide();due=now+1450;status(Obscured);
        }
        return;
    }
    Result result{};RECT b{};
    bool found=meter.sample(w,mode,b,result);
    RECT after{};
    if(!eligibleWindow(w,host)||!GetWindowRect(w,&after)||!EqualRect(&box,&after)){
        clearTarget();return;
    }
    due=now+1450;
    if(!found){
        badge.hide();
        ++errors;
        if(errors>=5)due=now+5000;
        if(errors%6==0)meter.close();
        status(errors>=10?Unsupported:Searching);
        return;
    }
    errors=0;lastRing=b;
    if(result.state==State::Visible&&badge.paint(w,b,result.percent)){
        if(!startupComplete) {
            startupComplete=true;
            SetTimer(mainWindow,2,4000,nullptr);
        }
        status(Attached,&result);return;
    }
    badge.hide();
    if(result.state==State::Choose){
        status(Ambiguous);
        if(!asked&&GetForegroundWindow()==w)PostMessageW(mainWindow,showPicker,0,0);
    }else status(result.state==State::Conflict?Conflict:result.state==State::Missing?Unavailable:Obscured);
}
// 只接收窗口位置与前台变化通知。事件本身不做跨进程读取。
static bool queued=false;
static void CALLBACK changed(HWINEVENTHOOK,DWORD event,HWND w,LONG obj,LONG child,DWORD,DWORD){
    if(event==EVENT_OBJECT_LOCATIONCHANGE&&(w!=target||obj!=OBJID_WINDOW||child!=CHILDID_SELF))return;
    if(!queued)queued=PostMessageW(mainWindow,poke,0,0)!=0;
}
static LRESULT CALLBACK wnd(HWND w,UINT msg,WPARAM wp,LPARAM lp){
    if(msg==notifyTray){
        if(lp==WM_RBUTTONUP||lp==WM_CONTEXTMENU||lp==WM_LBUTTONUP)menu();
        return 0;
    }
    if(msg==taskbarCreated&&taskbarCreated){addTray();return 0;}
    switch(msg){
        case WM_NCHITTEST:return HTTRANSPARENT;
        case WM_MOUSEACTIVATE:return MA_NOACTIVATE;
        case WM_DISPLAYCHANGE:case WM_DPICHANGED:case WM_THEMECHANGED:
            if(w==mainWindow)refresh(false);return 0;
        case WM_TIMER:
            if(wp==2){
                // 首次加载 COM、字体和托盘后只归还一次启动页，不改变内存上限。
                KillTimer(w,2);
                SetProcessWorkingSetSize(GetCurrentProcess(),(SIZE_T)-1,(SIZE_T)-1);
                return 0;
            }
            tick();return 0;
        case poke:queued=false;tick();return 0;
        case showPicker:pick();return 0;
        case WM_CLOSE:if(w==mainWindow)PostQuitMessage(0);return 0;
        case WM_ENDSESSION:if(wp)PostQuitMessage(0);return 0;
    }
    return DefWindowProcW(w,msg,wp,lp);
}
int WINAPI WinMain(HINSTANCE app,HINSTANCE,LPSTR cmd,int){
    // 仅当用户明确调用设置命令时才写入启动文件夹。平时启动不会重新创建已取消的入口。
    if(cmd&&(!strcmp(cmd,"--enable-startup")||!strcmp(cmd,"--disable-startup"))){
        if(FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED)))return 2;
        bool ok=setStartup(!strcmp(cmd,"--enable-startup"));
        CoUninitialize();return ok?0:6;
    }
    instance=app;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    refreshEvent=CreateEventW(nullptr,FALSE,FALSE,L"Local\\QuotaRing-1-Refresh-8F2043D5");
    if(!refreshEvent)return 1;
    if(GetLastError()==ERROR_ALREADY_EXISTS){SetEvent(refreshEvent);CloseHandle(refreshEvent);return 0;}
    WNDCLASSW c{};c.hInstance=app;c.lpfnWndProc=wnd;c.lpszClassName=L"QuotaRingControl10";
    c.hCursor=LoadCursorW(nullptr,IDC_ARROW);
    if(!RegisterClassW(&c))return 3;
    mainWindow=CreateWindowExW(WS_EX_TOOLWINDOW,c.lpszClassName,L"QuotaRing",WS_POPUP,0,0,0,0,nullptr,nullptr,app,nullptr);
    if(!mainWindow)return 4;
    loadMode();
    if(FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED)))return 2;
    badge.hwnd=CreateWindowExW(WS_EX_TOOLWINDOW|WS_EX_LAYERED|WS_EX_NOACTIVATE|WS_EX_TRANSPARENT,
        c.lpszClassName,L"QuotaRingDigits",WS_POPUP,0,0,0,0,nullptr,nullptr,app,nullptr);
    if(!mainWindow||!badge.hwnd)return 4;
    c.lpszClassName=L"QuotaRingChoice";c.lpfnWndProc=pickerProc;c.hbrBackground=(HBRUSH)(COLOR_BTNFACE+1);RegisterClassW(&c);
    taskbarCreated=RegisterWindowMessageW(L"TaskbarCreated");
    tray.cbSize=sizeof tray;tray.hWnd=mainWindow;tray.uID=1;
    tray.uFlags=NIF_ICON|NIF_TIP|NIF_MESSAGE;
    tray.hIcon=ringIcon();tray.uCallbackMessage=notifyTray;
    StringCchCopyW(tray.szTip,128,L"QuotaRing · 正在检测");
    addTray();
    auto focusHook=SetWinEventHook(EVENT_SYSTEM_FOREGROUND,EVENT_SYSTEM_FOREGROUND,nullptr,changed,0,0,WINEVENT_OUTOFCONTEXT);
    tick();
    bool running=true;
    while(running){
        HANDLE waits[]={refreshEvent,client};
        DWORD count=client?2:1;
        auto result=MsgWaitForMultipleObjectsEx(count,waits,INFINITE,QS_ALLINPUT,MWMO_INPUTAVAILABLE);
        if(result==WAIT_FAILED)break;
        if(result==WAIT_OBJECT_0)refresh(true);
        else if(count==2&&result==WAIT_OBJECT_0+1)tick();
        MSG msg;
        while(PeekMessageW(&msg,nullptr,0,0,PM_REMOVE)){
            if(msg.message==WM_QUIT){running=false;break;}
            if(!picker||!IsDialogMessageW(picker,&msg)){TranslateMessage(&msg);DispatchMessageW(&msg);}
        }
    }
    KillTimer(mainWindow,1);KillTimer(mainWindow,2);
    if(focusHook)UnhookWinEvent(focusHook);
    if(moveHook)UnhookWinEvent(moveHook);
    meter.close();badge.hide();
    Shell_NotifyIconW(NIM_DELETE,&tray);DestroyIcon(tray.hIcon);
    if(picker)DestroyWindow(picker);
    DestroyWindow(badge.hwnd);DestroyWindow(mainWindow);
    CloseHandle(refreshEvent);if(client)CloseHandle(client);
    CoUninitialize();return 0;
}
