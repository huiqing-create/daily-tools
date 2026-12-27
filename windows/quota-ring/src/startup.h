#pragma once
#include <shlobj.h>
#include <strsafe.h>

// 只管理当前用户“启动”目录中的 QuotaRing.lnk。调用线程已初始化 COM。
// 不使用 Resolve，不启动快捷方式，不修改同名的其他文件。
namespace qr_startup {
enum class State { Missing, Ours, Conflict };

struct Link {
    IShellLinkW* shell=nullptr;
    IPersistFile* file=nullptr;
    Link(){
        if(SUCCEEDED(CoCreateInstance(__uuidof(ShellLink),nullptr,CLSCTX_INPROC_SERVER,
                                      IID_PPV_ARGS(&shell))))
            shell->QueryInterface(IID_PPV_ARGS(&file));
    }
    ~Link(){
        if(file)file->Release();
        if(shell)shell->Release();
    }
    Link(const Link&)=delete;
    Link& operator=(const Link&)=delete;
};

struct Entry {
    wchar_t folder[MAX_PATH]{},path[MAX_PATH]{},exe[MAX_PATH]{};
    bool init(bool create){
#ifdef QUOTARING_STARTUP_TEST
        // 测试程序仅访问独立测试目录，编译时排除实际用户启动目录。
        if(!testStartupFolder(folder,ARRAYSIZE(folder)))return false;
#else
        if(SHGetFolderPathW(nullptr,CSIDL_STARTUP|(create?CSIDL_FLAG_CREATE:0),
                            nullptr,SHGFP_TYPE_CURRENT,folder)!=S_OK)return false;
#endif
        DWORD n=GetModuleFileNameW(nullptr,exe,ARRAYSIZE(exe));
        return n && n<ARRAYSIZE(exe) && folder[0] &&
            SUCCEEDED(StringCchPrintfW(path,ARRAYSIZE(path),L"%s\\QuotaRing.lnk",folder));
    }
    State inspect()const{
        DWORD attr=GetFileAttributesW(path);
        if(attr==INVALID_FILE_ATTRIBUTES)
            return GetLastError()==ERROR_FILE_NOT_FOUND?State::Missing:State::Conflict;
        if(attr&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT))return State::Conflict;
        Link link;
        if(!link.file || FAILED(link.file->Load(path,STGM_READ)))return State::Conflict;
        wchar_t target[MAX_PATH]{},args[1024]{};
        if(link.shell->GetPath(target,ARRAYSIZE(target),nullptr,SLGP_RAWPATH)!=S_OK ||
           link.shell->GetArguments(args,ARRAYSIZE(args))!=S_OK || args[0] ||
           lstrcmpiW(target,exe)!=0)return State::Conflict;
        return State::Ours;
    }
    bool install()const{
        wchar_t work[MAX_PATH]{};
        if(FAILED(StringCchCopyW(work,ARRAYSIZE(work),exe)))return false;
        wchar_t* sep=wcsrchr(work,L'\\');
        if(!sep)return false;
        if(sep==work+2 && work[1]==L':')++sep;
        *sep=0;
        Link link;
        if(!link.file || FAILED(link.shell->SetPath(exe)) ||
           FAILED(link.shell->SetWorkingDirectory(work)) ||
           FAILED(link.shell->SetDescription(L"QuotaRing · 登录后等待 ChatGPT")))return false;
        // 先保存为临时文件，移动时不覆盖任何并发创建的同名入口。
        wchar_t temp[MAX_PATH]{};
        if(!GetTempFileNameW(folder,L"Qrg",0,temp))return false;
        if(SUCCEEDED(link.file->Save(temp,FALSE)) && MoveFileW(temp,path))return true;
        DeleteFileW(temp);
        return false;
    }
};
}

static bool startupEnabled(){
    qr_startup::Entry e;
    return e.init(false)&&e.inspect()==qr_startup::State::Ours;
}

static bool setStartup(bool enabled){
    using qr_startup::State;
    qr_startup::Entry e;
    if(!e.init(enabled))return false;
    State before=e.inspect();
    if(before==State::Conflict)return false;
    if(enabled)return before==State::Ours || (e.install() && e.inspect()==State::Ours);
    return before==State::Missing || (DeleteFileW(e.path) && e.inspect()==State::Missing);
}
