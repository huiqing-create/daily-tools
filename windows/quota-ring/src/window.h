#pragma once
// 只跟踪一个桌面主窗口。切换到其他进程时保留原目标，排除托盘、悬浮菜单、
// 最小化窗口和位于其他虚拟桌面的窗口。首次启动时也能找到可见的后台窗口。
static bool eligibleWindow(HWND w,DWORD pid){
    if(!hostPid(w,pid)||!IsWindowVisible(w)||IsIconic(w)||GetWindow(w,GW_OWNER))return false;
    if(GetWindowLongW(w,GWL_EXSTYLE)&WS_EX_TOOLWINDOW)return false;
    RECT box{};
    return GetWindowRect(w,&box)&&box.right-box.left>=280&&box.bottom-box.top>=150&&!cloaked(w);
}
static HWND pickWindow(DWORD pid,HWND previous){
    HWND fg=GetForegroundWindow();
    if(eligibleWindow(fg,pid))return fg;
    if(eligibleWindow(previous,pid))return previous;
    struct Choice {DWORD pid; HWND w;} choice{pid,nullptr};
    EnumWindows([](HWND w,LPARAM data)->BOOL {
        auto &out=*(Choice*)data;
        if(!eligibleWindow(w,out.pid))return TRUE;
        out.w=w;return FALSE;
    },(LPARAM)&choice);
    return choice.w;
}
