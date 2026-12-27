#pragma once
#include <uiautomation.h>
#include "quota.h"

// 仅使用本地“用量”按钮，缓存元素，不缓存账号或读数。
struct Meter {
    IUIAutomation *ui=nullptr;
    IUIAutomationCondition *query=nullptr;
    IUIAutomationElement *button=nullptr;
    HWND owner=nullptr;
    HRESULT hr=S_OK;
    void forget() { if(button)button->Release(); button=nullptr; owner=nullptr; }
    void close() {
        forget();
        if(query)query->Release();
        if(ui)ui->Release();
        query=nullptr; ui=nullptr;
    }
    bool init() {
        close();
        hr=CoCreateInstance(__uuidof(CUIAutomation8),nullptr,CLSCTX_INPROC_SERVER,
                            __uuidof(IUIAutomation),(void**)&ui);
        if(FAILED(hr))return false;
        IUIAutomation2 *limits=nullptr;
        if(SUCCEEDED(ui->QueryInterface(__uuidof(IUIAutomation2),(void**)&limits))) {
            limits->put_ConnectionTimeout(900);
            limits->put_TransactionTimeout(700);
            limits->Release();
        }
        IUIAutomationCondition *names[3]{}, *type=nullptr, *any=nullptr;
        const wchar_t *labels[]={L"用量",L"使用量",L"Usage"};
        for(int i=0;i<3 && SUCCEEDED(hr);++i) {
            VARIANT v{};v.vt=VT_BSTR;v.bstrVal=SysAllocString(labels[i]);
            hr=ui->CreatePropertyCondition(UIA_NamePropertyId,v,&names[i]);
            VariantClear(&v);
        }
        VARIANT v{};v.vt=VT_I4;v.lVal=UIA_ButtonControlTypeId;
        if(SUCCEEDED(hr))hr=ui->CreatePropertyCondition(UIA_ControlTypePropertyId,v,&type);
        if(SUCCEEDED(hr))hr=ui->CreateOrConditionFromNativeArray(names,3,&any);
        if(SUCCEEDED(hr))hr=ui->CreateAndCondition(type,any,&query);
        if(type)type->Release();
        for(auto p:names)if(p)p->Release();
        if(any)any->Release();
        return SUCCEEDED(hr);
    }
    static bool valid(RECT b,RECT win) {
        int w=b.right-b.left,h=b.bottom-b.top;
        return h>=20 && h<=152 && abs(w-h)*5<=h && b.top>=win.top &&
            b.left>=win.left && b.right<=win.right && b.bottom<=win.bottom &&
            win.bottom-b.bottom<=h*3/2 && b.left-win.left<=h*24 &&
            (b.left-win.left)*100<=(win.right-win.left)*60;
    }
    bool sample(HWND hwnd,Mode mode,RECT &b,Result &reading) {
        if(!query && !init())return false;
        if(owner!=hwnd)forget();
        hr=S_OK;
        if(!button) {
            IUIAutomationElement* root=nullptr;
            hr=ui->ElementFromHandle(hwnd,&root);
            if(FAILED(hr)||!root)return false;
            hr=root->FindFirst(TreeScope_Descendants,query,&button);
            root->Release();
            if(FAILED(hr)||!button)return false;
            owner=hwnd;
        }
        BOOL off=TRUE; RECT win{}; BSTR name=nullptr;
        if(FAILED(hr=button->get_CurrentIsOffscreen(&off))||off ||
           FAILED(hr=button->get_CurrentBoundingRectangle(&b))|| !GetWindowRect(hwnd,&win)||
           !valid(b,win)||FAILED(hr=button->get_CurrentName(&name))) {
            forget(); return false;
        }
        bool matched=name && (!wcscmp(name,L"用量")||!wcscmp(name,L"使用量")||!wcscmp(name,L"Usage"));
        SysFreeString(name);
        if(!matched){forget();return false;}
        const PROPERTYID props[]={UIA_FullDescriptionPropertyId,UIA_HelpTextPropertyId,UIA_LegacyIAccessibleDescriptionPropertyId};
        VARIANT items[3]{}; const wchar_t* fields[3]{};
        for(int i=0;i<3;i++) {
            auto e=button->GetCurrentPropertyValue(props[i],&items[i]);
            if(FAILED(e))hr=e;
            if(SUCCEEDED(e)&&items[i].vt==VT_BSTR && SysStringLen(items[i].bstrVal)<=256)
                fields[i]=items[i].bstrVal;
        }
        reading=parseQuota(mode,fields[0],fields[1],fields[2]);
        for(auto &v:items)VariantClear(&v);
        if(FAILED(hr)) {forget();return false;}
        return true;
    }
};
