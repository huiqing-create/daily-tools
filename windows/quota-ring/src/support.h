#pragma once
#include <tlhelp32.h>
#include <shellapi.h>
#include <strsafe.h>
#include <commctrl.h>
#include "quota.h"

constexpr wchar_t title[]=L"QuotaRing";
constexpr UINT poke=WM_APP+1, notifyTray=WM_APP+2, showPicker=WM_APP+3;
constexpr int autoId=101, fiveId=102, weekId=103, retryId=104, quitId=105, logId=106, startupId=107;
constexpr wchar_t cfgName[]=L"QuotaRing.ini", logName[]=L"QuotaRing.log";
static bool logging=false;
static Mode mode=Mode::Auto;
static wchar_t dir[MAX_PATH*2]{};
static int prompt(HWND parent,const wchar_t* text,UINT icons=MB_ICONINFORMATION) {
    return MessageBoxW(parent,text,title,MB_OK|icons|MB_SETFOREGROUND);
}
static HANDLE dataHandle(const wchar_t *name,DWORD access,DWORD action) {
    wchar_t path[ARRAYSIZE(dir)];
    if(!dir[0]||FAILED(StringCchPrintfW(path,ARRAYSIZE(path),L"%s%s",dir,name)))return INVALID_HANDLE_VALUE;
    HANDLE file=CreateFileW(path,access,FILE_SHARE_READ,nullptr,action,FILE_FLAG_OPEN_REPARSE_POINT,nullptr);
    if(file!=INVALID_HANDLE_VALUE) {
        BY_HANDLE_FILE_INFORMATION info{};
        if(!GetFileInformationByHandle(file,&info)||info.nNumberOfLinks!=1 ||
           info.dwFileAttributes&(FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_DIRECTORY)){
            CloseHandle(file);return INVALID_HANDLE_VALUE;
        }
    }
    return file;
}
static void loadMode() {
    DWORD n=GetModuleFileNameW(nullptr,dir,ARRAYSIZE(dir));
    if(!n||n>=ARRAYSIZE(dir)){dir[0]=0;return;}
    while(n&&dir[n-1]!=L'\\')--n;
    dir[n]=0;
    HANDLE file=dataHandle(cfgName,GENERIC_READ,OPEN_EXISTING);
    if(file==INVALID_HANDLE_VALUE)return;
    char s[64]{};DWORD got=0;
    if(ReadFile(file,s,sizeof(s)-1,&got,nullptr)){
        if(!strcmp(s,"[QuotaRing]\r\nmode=weekly\r\n"))mode=Mode::Week;
        if(!strcmp(s,"[QuotaRing]\r\nmode=fiveHour\r\n"))mode=Mode::Five;
    }
    CloseHandle(file);
}
static bool saveMode(Mode value){
    HANDLE file=dataHandle(cfgName,GENERIC_WRITE,OPEN_ALWAYS);
    if(file==INVALID_HANDLE_VALUE)return false;
    const char* s=value==Mode::Five?"[QuotaRing]\r\nmode=fiveHour\r\n":
        value==Mode::Week?"[QuotaRing]\r\nmode=weekly\r\n":"[QuotaRing]\r\nmode=auto\r\n";
    DWORD w=0,len=(DWORD)strlen(s);
    bool ok=WriteFile(file,s,len,&w,nullptr)&&w==len&&SetEndOfFile(file);
    CloseHandle(file);return ok;
}
// 日志只写版本、时间、状态与 HRESULT。单文件上限约 128 KiB。
static bool diagnostic(const wchar_t* state,HRESULT code=S_OK) {
    if(!logging)return true;
    HANDLE file=dataHandle(logName,GENERIC_WRITE,OPEN_ALWAYS);
    if(file==INVALID_HANDLE_VALUE)return false;
    if(GetFileSize(file,nullptr)>=131072)SetEndOfFile(file);
    SetFilePointer(file,0,nullptr,FILE_END);
    SYSTEMTIME t;GetLocalTime(&t);
    wchar_t line[180];StringCchPrintfW(line,ARRAYSIZE(line),L"%04d-%02d-%02d %02d:%02d:%02d v1.1 %s 0x%08lX\r\n",
        t.wYear,t.wMonth,t.wDay,t.wHour,t.wMinute,t.wSecond,state,(unsigned long)code);
    char utf8[540];int bytes=WideCharToMultiByte(CP_UTF8,0,line,-1,utf8,sizeof(utf8),nullptr,nullptr)-1;
    DWORD w=0;bool ok=bytes>0&&WriteFile(file,utf8,bytes,&w,nullptr)&&w==(DWORD)bytes;
    CloseHandle(file);return ok;
}
static bool hostPid(HWND w,DWORD pid){
    DWORD actual=0; GetWindowThreadProcessId(w,&actual);return w && actual==pid;
}
static bool isDesktop(HANDLE process){
    wchar_t path[1024];DWORD n=ARRAYSIZE(path);
    if(!QueryFullProcessImageNameW(process,0,path,&n))return false;
    wchar_t *s=wcsrchr(path,L'\\');
    if(!s||s-path>=960)return false;
    *s=0;
    StringCchCatW(path,ARRAYSIZE(path),L"\\resources");
    DWORD attr=GetFileAttributesW(path);
    return attr!=INVALID_FILE_ATTRIBUTES&&(attr&FILE_ATTRIBUTE_DIRECTORY);
}
// 同一登录会话内优先前台 PID，其次有可见主窗口的主进程。命令行版不带 resources。
static DWORD findHost(){
    HANDLE snap=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if(snap==INVALID_HANDLE_VALUE)return 0;
    DWORD sid=0;ProcessIdToSessionId(GetCurrentProcessId(),&sid);
    struct Candidate {DWORD pid,parent;int rank;};
    Candidate list[192]{};int count=0;
    PROCESSENTRY32W p{};p.dwSize=sizeof p;
    for(BOOL more=Process32FirstW(snap,&p);more&&count<192;more=Process32NextW(snap,&p)){
        if(lstrcmpiW(p.szExeFile,L"ChatGPT.exe")&&lstrcmpiW(p.szExeFile,L"Codex.exe"))continue;
        DWORD ps=0;
        if(!ProcessIdToSessionId(p.th32ProcessID,&ps)||ps!=sid)continue;
        HANDLE h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION|SYNCHRONIZE,FALSE,p.th32ProcessID);
        if(!h)continue;
        if(isDesktop(h))list[count++]={p.th32ProcessID,p.th32ParentProcessID,1};
        CloseHandle(h);
    }
    CloseHandle(snap);
    DWORD winner=0;int high=0;
    for(int i=0;i<count;i++){
        auto &c=list[i];
        for(int j=0;j<count;j++)if(c.parent==list[j].pid)c.rank=0;
        if(!c.rank)continue;
        if(hostPid(GetForegroundWindow(),c.pid))c.rank=4;
        else EnumWindows([](HWND w,LPARAM data)->BOOL {
            auto &entry=*(Candidate*)data;
            if(hostPid(w,entry.pid)&& IsWindowVisible(w)&&!GetWindow(w,GW_OWNER)){
                entry.rank=3;return FALSE;
            }return TRUE;
        },(LPARAM)&c);
        if(c.rank>high){high=c.rank;winner=c.pid;}
    }
    return winner;
}
static HICON ringIcon(){
    constexpr int n=32;
    BITMAPINFO info{};info.bmiHeader={sizeof(BITMAPINFOHEADER),n,-n,1,32,BI_RGB};
    DWORD *pixels=nullptr;
    HBITMAP color=CreateDIBSection(nullptr,&info,DIB_RGB_COLORS,(void**)&pixels,nullptr,0);
    BYTE empty[128]{}; HBITMAP mask=CreateBitmap(n,n,1,1,empty);
    if(color)for(int y=0;y<n;y++)for(int x=0;x<n;x++){
        int dx=x*2-31,dy=y*2-31,d=dx*dx+dy*dy;
        DWORD c=0;
        if(d<961)c=0xff123e42;
        if(d>=361&&d<=676)c=(dx>=0&&dy<0)?0xff67979b:0xffc8fff1;
        if(d<70)c=0xffffffff;
        pixels[y*n+x]=c;
    }
    ICONINFO ii{TRUE,0,0,mask,color};
    HICON icon=CreateIconIndirect(&ii);
    DeleteObject(mask);DeleteObject(color);return icon;
}
