// 两次启动隔离的模拟宿主，检查同一个待命实例是否自动附加、释放和重新附加。
// 构建后一份命名为 runner.exe，另一份命名为 qrhosttest.exe，旁边建空 resources 目录。
// runner.exe <仅识别 qrhosttest.exe 的测试版工具路径>。不得指向真实用户程序。
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <ole2.h>
#include <initguid.h>
#include <oleacc.h>
#include <stdio.h>
#include <wchar.h>
#include <strsafe.h>

constexpr wchar_t appClass[]=L"QuotaRingCycle11";
constexpr wchar_t hostClass[]=L"QuotaRingCycleHost11";
constexpr wchar_t hostTitle[]=L"QuotaRing 自动附加测试";
constexpr int buttonId=173;
static LRESULT CALLBACK hostProc(HWND w,UINT msg,WPARAM wp,LPARAM lp){
    if(msg==WM_CLOSE || msg==WM_TIMER){PostQuitMessage(msg==WM_TIMER?6:0);return 0;}
    return DefWindowProcW(w,msg,wp,lp);
}
static int host(int round){
    WNDCLASSW wc{};
    wc.hInstance=GetModuleHandleW(nullptr);wc.lpfnWndProc=hostProc;wc.lpszClassName=hostClass;
    wc.hbrBackground=(HBRUSH)(COLOR_WINDOW+1);
    wc.hCursor=LoadCursorW(nullptr,IDC_ARROW);
    if(!RegisterClassW(&wc))return 2;
    RECT area{};SystemParametersInfoW(SPI_GETWORKAREA,0,&area,0);
    int x=(area.left+area.right)/2-196+(round==2?40:0);
    int y=area.top+(area.bottom-area.top)/7;
    HWND frame=CreateWindowExW(0,hostClass,hostTitle,WS_POPUP|WS_BORDER,
        x,y,392,168,nullptr,nullptr,wc.hInstance,nullptr);
    if(!frame)return 3;
    HWND button=CreateWindowExW(0,L"BUTTON",L"用量",WS_CHILD|WS_VISIBLE|BS_PUSHBUTTON,
        round==1?96:172,120,36,36,frame,(HMENU)(INT_PTR)buttonId,wc.hInstance,nullptr);
    HWND label=CreateWindowExW(0,L"STATIC",round==1?L"QuotaRing  ·  自动附加测试":L"QuotaRing  ·  再次附加测试",
        WS_CHILD|WS_VISIBLE|SS_CENTER|SS_CENTERIMAGE,8,16,372,66,frame,nullptr,wc.hInstance,nullptr);
    if(label)SendMessageW(label,WM_SETFONT,(WPARAM)GetStockObject(DEFAULT_GUI_FONT),FALSE);
    IAccPropServices* service=nullptr;
    if(!button||FAILED(CoCreateInstance(CLSID_AccPropServices,nullptr,CLSCTX_INPROC_SERVER,
            IID_IAccPropServices,(void**)&service))){DestroyWindow(frame);return 4;}
    int code=5;
    if(SUCCEEDED(service->SetHwndPropStr(button,OBJID_CLIENT,CHILDID_SELF,PROPID_ACC_DESCRIPTION,
           round==1?L"每周用量：剩余 95%":L"每周用量：剩余 43%")) && SetTimer(frame,1,18000,nullptr)){
        ShowWindow(frame,SW_SHOW);UpdateWindow(frame);
        MSG msg{};
        int state;
        while((state=GetMessageW(&msg,nullptr,0,0))>0){TranslateMessage(&msg);DispatchMessageW(&msg);}
        if(!state)code=(int)msg.wParam;
        KillTimer(frame,1);
        service->ClearHwndProps(button,OBJID_CLIENT,CHILDID_SELF,&PROPID_ACC_DESCRIPTION,1);
    }
    service->Release();DestroyWindow(frame);
    return code;
}

struct Child {
    PROCESS_INFORMATION p{};
    const wchar_t *cls,*title;
    Child(const wchar_t *type,const wchar_t *caption):cls(type),title(caption){}
    bool launch(const wchar_t* file,const wchar_t* opt=L""){
        STARTUPINFOW si{};si.cb=sizeof(si);
        wchar_t line[2048];
        if(FAILED(StringCchPrintfW(line,ARRAYSIZE(line),L"\"%s\"%s",file,opt))||
           !CreateProcessW(file,line,nullptr,nullptr,FALSE,CREATE_NO_WINDOW,nullptr,nullptr,&si,&p)){
            printf("子进程创建失败 %lu\n",GetLastError());return false;
        }
        CloseHandle(p.hThread);return true;
    }
    bool alive() const {return p.hProcess&&WaitForSingleObject(p.hProcess,0)==WAIT_TIMEOUT;}
    HWND window(const wchar_t* name=nullptr) const{
        if(!alive())return nullptr;
        HWND current=nullptr;DWORD id=0;
        while((current=FindWindowExW(nullptr,current,cls,name?name:title))!=nullptr){
            if(GetWindowThreadProcessId(current,&id)&&id==p.dwProcessId)return current;
        }
        return nullptr;
    }
    bool stop(){
        if(!p.hProcess)return true;
        const auto limit=GetTickCount64()+3000;
        while(alive()&&GetTickCount64()<limit){
            auto w=window();DWORD id=0;
            if(w&&GetWindowThreadProcessId(w,&id)&&id==p.dwProcessId&&alive()){
                if(PostMessageW(w,WM_CLOSE,0,0))break;
            }
            Sleep(30);
        }
        DWORD status=STILL_ACTIVE;
        bool done=WaitForSingleObject(p.hProcess,4000)==WAIT_OBJECT_0&&GetExitCodeProcess(p.hProcess,&status);
        printf("子进程 %lu 正常关闭=%d 退出码=%lu\n",p.dwProcessId,done&&status==0,status);
        CloseHandle(p.hProcess);p.hProcess=nullptr;
        return done&&status==0;
    }
    ~Child(){stop();}
};

static bool standby(const Child& tool){
    auto start=GetTickCount64();
    while(tool.alive()&&GetTickCount64()-start<5500){
        if(tool.window()&&!IsWindowVisible(tool.window(L"QuotaRingDigits"))){
            Sleep(320);
            if(tool.window()&&!IsWindowVisible(tool.window(L"QuotaRingDigits")))return true;
        }
        Sleep(35);
    }
    return false;
}
static bool matched(const Child& tool,const Child& fixture){
    HWND hostWindow=fixture.window(),digits=tool.window(L"QuotaRingDigits");
    if(!hostWindow||!digits||!IsWindowVisible(hostWindow)||!IsWindowVisible(digits))return false;
    HWND button=GetDlgItem(hostWindow,buttonId);
    RECT a{},b{};
    if(!button||!GetWindowRect(button,&a)||!GetWindowRect(digits,&b)||
        a.left+a.right!=b.left+b.right||a.top+a.bottom!=b.top+b.bottom||
        b.right-b.left!=20||b.bottom-b.top!=20)return false;
    HWND w=hostWindow;
    for(int i=0;w&&i<1024;++i){
        w=GetWindow(w,GW_HWNDPREV);
        if(w==digits)return true;
    }
    return false;
}
static int run(const wchar_t* toolExe,const wchar_t* fixtureExe){
    Child tool(appClass,L"QuotaRing");
    if(!tool.launch(toolExe))return 10;
    bool idle=standby(tool);
    printf("首次启动，工具 PID=%lu 待命=%d\n",tool.p.dwProcessId,idle);
    if(!idle)return 11;
    for(int round=1;round<=2;round++){
        Child fixture(hostClass,hostTitle);
        const auto start=GetTickCount64();
        if(!fixture.launch(fixtureExe,round==1?L" --sample1":L" --sample2"))return 12;
        bool attached=false;
        while(tool.alive()&&fixture.alive()&&GetTickCount64()-start<12000){
            if(matched(tool,fixture)){attached=true;break;}
            Sleep(20);
        }
        auto elapsed=GetTickCount64()-start;
        Sleep(300);
        bool stable=attached&&matched(tool,fixture);
        printf("第 %d 轮，模拟宿主 PID=%lu 自动附加=%d 用时=%llu ms 稳定对齐=%d\n",
            round,fixture.p.dwProcessId,attached,elapsed,stable);
        bool clean=fixture.stop();
        if(!clean||!stable)return 13;
        bool back=standby(tool);
        printf("第 %d 轮，工具 PID=%lu 恢复待命=%d\n",round,tool.p.dwProcessId,back);
        if(!back)return 14;
    }
    return tool.stop()?0:15;
}
int main(){
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    int argc=0;
    LPWSTR *args=CommandLineToArgvW(GetCommandLineW(),&argc);
    if(!args||argc!=2){puts("用法：runner.exe <隔离测试版工具路径>");return 1;}
    wchar_t path[1024]{};
    DWORD n=GetModuleFileNameW(nullptr,path,ARRAYSIZE(path));
    wchar_t *filename=(n&&n<ARRAYSIZE(path))?wcsrchr(path,L'\\'):nullptr;
    if(!filename)return 1;
    ++filename;
    int code=1;
    if(!lstrcmpiW(filename,L"qrhosttest.exe")){
        int sample=!lstrcmpW(args[1],L"--sample1")?1:!lstrcmpW(args[1],L"--sample2")?2:0;
        if(sample&&SUCCEEDED(CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED))){
            code=host(sample);CoUninitialize();
        }
    }else if(!lstrcmpiW(filename,L"runner.exe")&&
             SUCCEEDED(StringCchCopyW(filename,ARRAYSIZE(path)-(filename-path),L"qrhosttest.exe"))){
        wchar_t tool[1024]{};
        DWORD len=GetFullPathNameW(args[1],ARRAYSIZE(tool),tool,nullptr);
        if(len&&len<ARRAYSIZE(tool)&&GetFileAttributesW(path)!=INVALID_FILE_ATTRIBUTES)code=run(tool,path);
    }
    LocalFree(args);return code;
}
