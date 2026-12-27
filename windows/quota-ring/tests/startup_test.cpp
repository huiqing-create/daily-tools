// 实际调用 Windows Shell 快捷方式接口。所有文件只在本次独立测试子目录下创建。
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <ole2.h>
#include <strsafe.h>
#include <stdio.h>

static wchar_t sandbox[MAX_PATH]{};
static bool testStartupFolder(wchar_t* out,size_t size){
    return sandbox[0] && SUCCEEDED(StringCchCopyW(out,size,sandbox));
}
#define QUOTARING_STARTUP_TEST
#include "../src/startup.h"

static int count,failed;
static void check(bool ok,const char* label){
    ++count;
    if(!ok){++failed;printf("失败 %s\n",label);}
}
static bool makeOther(const wchar_t* path,const wchar_t* target,const wchar_t* args){
    qr_startup::Link link;
    return link.file && SUCCEEDED(link.shell->SetPath(target)) &&
        SUCCEEDED(link.shell->SetArguments(args)) && SUCCEEDED(link.file->Save(path,FALSE));
}
int main(){
    if(FAILED(CoInitializeEx(nullptr,COINIT_MULTITHREADED)))return 2;
    DWORD n=GetModuleFileNameW(nullptr,sandbox,ARRAYSIZE(sandbox));
    if(!n || n>=ARRAYSIZE(sandbox))return 2;
    wchar_t* slash=wcsrchr(sandbox,L'\\');
    if(!slash)return 2;
    *slash=0;
    if(FAILED(StringCchCatW(sandbox,ARRAYSIZE(sandbox),L"\\启动项 测试")) ||
        !CreateDirectoryW(sandbox,nullptr))return 2;
    qr_startup::Entry e;
    if(!e.init(false))return 2;
    check(!startupEnabled(),"初始无启动项");
    check(setStartup(false),"关闭未配置的启动项");
    check(setStartup(true),"写入并读回");
    check(startupEnabled(),"真实文件检测");
    check(setStartup(true),"重复开启");
    check(setStartup(false) && !startupEnabled(),"删除并验证");
    wchar_t other[MAX_PATH]{};
    if(!GetSystemDirectoryW(other,ARRAYSIZE(other)) ||
       FAILED(StringCchCatW(other,ARRAYSIZE(other),L"\\notepad.exe")))return 2;
    check(makeOther(e.path,other,L""),"创建异目标快捷方式");
    check(!startupEnabled() && !setStartup(true) && !setStartup(false) &&
          GetFileAttributesW(e.path)!=INVALID_FILE_ATTRIBUTES,"拒绝覆盖或删除异目标快捷方式");
    if(!DeleteFileW(e.path))return 2;
    check(makeOther(e.path,e.exe,L"--test"),"创建带参数快捷方式");
    check(!startupEnabled() && !setStartup(true) && !setStartup(false) &&
          GetFileAttributesW(e.path)!=INVALID_FILE_ATTRIBUTES,"保留同目标不同参数");
    if(!DeleteFileW(e.path))return 2;
    HANDLE h=CreateFileW(e.path,GENERIC_WRITE,0,nullptr,CREATE_NEW,FILE_ATTRIBUTE_NORMAL,nullptr);
    if(h==INVALID_HANDLE_VALUE)return 2;
    CloseHandle(h);
    check(!startupEnabled() && !setStartup(true) && !setStartup(false) &&
          GetFileAttributesW(e.path)!=INVALID_FILE_ATTRIBUTES,"保留同名无效文件");
    if(!DeleteFileW(e.path))return 2;
    check(!!RemoveDirectoryW(sandbox),"无临时文件残留");
    CoUninitialize();
    printf("启动项测试 %d/%d 通过。\n",count-failed,count);
    return failed?1:0;
}
