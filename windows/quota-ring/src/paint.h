#pragma once
// 每次只构建圆心大小的 32 位位图。4 倍字形采样，按实际墨迹边界居中。
struct Canvas {
    HDC dc{};
    HBITMAP bmp{};
    HGDIOBJ old{};
    DWORD *px{};
    int side;
    explicit Canvas(int n):side(n) {
        BITMAPINFO bi{};
        bi.bmiHeader={sizeof(BITMAPINFOHEADER),n,-n,1,32,BI_RGB};
        dc=CreateCompatibleDC(nullptr);
        bmp=CreateDIBSection(dc,&bi,DIB_RGB_COLORS,(void**)&px,nullptr,0);
        if(bmp&&dc)old=SelectObject(dc,bmp);
    }
    ~Canvas(){
        if(old)SelectObject(dc,old);
        if(bmp)DeleteObject(bmp);
        if(dc)DeleteDC(dc);
    }
    Canvas(const Canvas&)=delete;
    bool text(int value,COLORREF bg){
        if(!old||value<0||value>100)return false;
        const int n=side, k=4;
        Canvas glyph(n*2*k);
        if(!glyph.old)return false;
        int em=MulDiv(n*k,value==100?62:value>=10?71:79,100);
        HFONT font=CreateFontW(-em,0,0,0,FW_SEMIBOLD,FALSE,FALSE,FALSE,DEFAULT_CHARSET,
            OUT_TT_PRECIS,CLIP_DEFAULT_PRECIS,ANTIALIASED_QUALITY,DEFAULT_PITCH,L"Segoe UI");
        if(!font)return false;
        HGDIOBJ prev=SelectObject(glyph.dc,font);
        wchar_t digits[5];int len=wsprintfW(digits,L"%d",value);
        SetTextColor(glyph.dc,RGB(255,255,255));SetBkColor(glyph.dc,0);
        TextOutW(glyph.dc,1,1,digits,len);
        SelectObject(glyph.dc,prev);DeleteObject(font);GdiFlush();
        int N=glyph.side,l=N,t=N,r=0,b=0;
        for(int j=0;j<N;++j) for(int i=0;i<N;++i) if(glyph.px[j*N+i]&255) {
            if(i<l)l=i;if(i>r)r=i;if(j<t)t=j;if(j>b)b=j;
        }
        if(l>r||t>b)return false;
        int w=r-l+1,h=b-t+1;
        int limit=MulDiv(n*k,value==100?80:74,100);
        int width=w<limit?w:limit;
        int x0=(n*k-width)/2,y0=(n*k-h)/2;
        int red=GetRValue(bg),green=GetGValue(bg),blue=GetBValue(bg);
        bool light=(red*299+green*587+blue*114)>132000;
        for(int y=0;y<n;++y)for(int x=0;x<n;++x) {
            int ink=0,cover=0;
            for(int v=0;v<k;++v)for(int u=0;u<k;++u){
                int i=x*k+u,j=y*k+v,dx=2*i+1-n*k,dy=2*j+1-n*k;
                if(dx*dx+dy*dy>n*k*n*k)continue;
                ++cover;
                if(i>=x0&&i<x0+width&&j>=y0&&j<y0+h)
                    ink+=glyph.px[(j-y0+t)*N+l+(2*(i-x0)+1)*w/(2*width)]&255;
            }
            auto mix=[&](int a,int c)->DWORD{
                return (a*(cover*255-ink)+c*ink+2040)/4080;
            };
            px[y*n+x]=(((cover*255+8)/16u)<<24)|(mix(red,light?34:248)<<16)|
                (mix(green,light?40:249)<<8)|mix(blue,light?48:251);
        }
        return true;
    }
};

#include <dwmapi.h>

static bool cloaked(HWND w){
    DWORD state=0;
    return SUCCEEDED(DwmGetWindowAttribute(w,DWMWA_CLOAKED,&state,sizeof(state)))&&state;
}
struct Badge {
    HWND hwnd=nullptr;
    bool shown=false;
    int x=0,y=0,side=0,value=-1;
    COLORREF bg=CLR_INVALID;
    static RECT pixels(RECT b){
        int cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
        int radius=MulDiv(b.bottom-b.top,10,36);
        return {cx-radius,cy-radius,cx+radius,cy+radius};
    }
    bool hit(HWND host,int px,int py) const {
        HWND w=WindowFromPoint({px,py});
        return w && (w==hwnd||GetAncestor(w,GA_ROOT)==host);
    }
    // 检查整个数字范围。屏幕命中测试补充非矩形窗口、子窗口和系统弹出层。
    bool clearPixels(HWND host,RECT r) const {
        if(!IsWindowVisible(host)||IsIconic(host)||cloaked(host)||
           r.right<=r.left||r.bottom<=r.top)return false;
        int cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;
        if(!hit(host,cx,cy))return false;
        int xs[]={r.left,cx,r.right-1},ys[]={r.top,cy,r.bottom-1};
        for(int i:xs)for(int j:ys)if((i!=cx||j!=cy)&&!hit(host,i,j))return false;
        // 不能只看圆心。窄条形的遮挡也应隐藏整组数字，避免读成另一个数。
        HWND w=host;
        for(int i=0;i<1024;++i){
            w=GetWindow(w,GW_HWNDPREV);
            if(!w)return true;
            if(w==hwnd||!IsWindowVisible(w)||IsIconic(w))continue;
            RECT bounds{},common{};
            if(!GetWindowRect(w,&bounds)||!IntersectRect(&common,&r,&bounds)||cloaked(w))continue;
            LONG ex=GetWindowLongW(w,GWL_EXSTYLE);
            if(ex&WS_EX_LAYERED){
                BYTE alpha=0;DWORD flags=0;
                if(GetLayeredWindowAttributes(w,nullptr,&alpha,&flags)&&(flags&LWA_ALPHA)&&!alpha)continue;
                // 穿透的透明窗口由上面的命中测试处理，避免把空白遮罩当作实心窗口。
                if(ex&WS_EX_TRANSPARENT)continue;
            }
            RECT frame{};
            if(SUCCEEDED(DwmGetWindowAttribute(w,DWMWA_EXTENDED_FRAME_BOUNDS,&frame,sizeof(frame)))
                &&!IntersectRect(&common,&r,&frame))continue;
            HRGN region=CreateRectRgn(0,0,0,0);
            if(region){
                int kind=GetWindowRgn(w,region);
                OffsetRect(&common,-bounds.left,-bounds.top);
                bool skip=kind!=ERROR&&!RectInRegion(region,&common);
                DeleteObject(region);
                if(skip)continue;
            }
            return false;
        }
        return false;
    }
    bool clearButton(HWND host,RECT b) const {return clearPixels(host,pixels(b));}
    static constexpr UINT noMove=SWP_NOACTIVATE|SWP_NOOWNERZORDER|SWP_NOMOVE|SWP_NOSIZE;
    bool above(HWND host) const {
        HWND w=host;
        for(int i=0;w&&i<1024;++i){
            w=GetWindow(w,GW_HWNDPREV);
            if(w==hwnd)return true;
        }
        return false;
    }
    bool normal() const {return !(GetWindowLongW(hwnd,GWL_EXSTYLE)&WS_EX_TOPMOST);}
    // 只移动自己的窗体，插入到宿主上一层，其他普通应用仍可盖住它。
    bool place(HWND host,bool show){
        HWND prev=GetWindow(host,GW_HWNDPREV);
        if(prev==hwnd&&!show&&normal())return true;
        UINT flags=noMove|(show?SWP_SHOWWINDOW:0);
        bool front=GetForegroundWindow()==host;
        if(prev==hwnd){
            if(!SetWindowPos(hwnd,nullptr,0,0,0,0,flags|SWP_NOZORDER))return false;
        }else{
            if(!prev||(GetWindowLongW(prev,GWL_EXSTYLE)&WS_EX_TOPMOST))
                prev=front?HWND_TOP:HWND_NOTOPMOST;
            if(!SetWindowPos(hwnd,prev,0,0,0,0,flags))return false;
        }
        if(!normal()&&!SetWindowPos(hwnd,HWND_NOTOPMOST,0,0,0,0,noMove))return false;
        if(above(host)&&normal())return true;
        // 部分前台激活会把普通窗口压到宿主后方。只在宿主位于前台时沿用 1.0.1 修复。
        if(!front||GetForegroundWindow()!=host)return false;
        if(!SetWindowPos(hwnd,HWND_TOPMOST,0,0,0,0,noMove))return false;
        if(!SetWindowPos(hwnd,HWND_NOTOPMOST,0,0,0,0,noMove))return false;
        return GetForegroundWindow()==host&&above(host)&&normal();
    }
    bool ensureOrder(HWND host) {
        return IsWindowVisible(hwnd)&&clearPixels(host,{x,y,x+side,y+side})&&place(host,false);
    }
    void hide(){
        if(shown||IsWindowVisible(hwnd))ShowWindow(hwnd,SW_HIDE);
        if(!normal())SetWindowPos(hwnd,HWND_NOTOPMOST,0,0,0,0,noMove);
        shown=false;
    }
    bool paint(HWND owner,RECT b,int percent){
        RECT r=pixels(b);int n=r.right-r.left;
        if(!clearPixels(owner,r))return false;
        POINT at{r.left,r.top};
        POINT samples[]={{r.left-1,r.top-1},{r.right,r.top-1},{r.right,r.bottom},{r.left-1,r.bottom}};
        COLORREF color=CLR_INVALID;
        for(auto p:samples)if(hit(owner,p.x,p.y)){
            HDC display=GetDC(nullptr);
            if(!display)return false;
            color=GetPixel(display,p.x,p.y);
            ReleaseDC(nullptr,display);
            if(color!=CLR_INVALID)break;
        }
        if(color==CLR_INVALID)return false;
        bool repaint=side!=n||value!=percent||bg!=color;
        if(repaint){
            Canvas img(n);
            if(!img.text(percent,color))return false;
            POINT origin{};SIZE size{n,n};
            BLENDFUNCTION blend{AC_SRC_OVER,0,255,AC_SRC_ALPHA};
            if(!UpdateLayeredWindow(hwnd,nullptr,&at,&size,img.dc,&origin,0,&blend,ULW_ALPHA))return false;
            value=percent;side=n;bg=color;
        }else if(x!=at.x||y!=at.y){
            if(!SetWindowPos(hwnd,nullptr,at.x,at.y,0,0,SWP_NOSIZE|SWP_NOACTIVATE|SWP_NOZORDER))return false;
        }
        x=at.x;y=at.y;
        if(!place(owner,!shown||!IsWindowVisible(hwnd)))return false;
        shown=true;
        return IsWindowVisible(hwnd);
    }
    bool move(int dx,int dy) {
        if(!shown)return false;
        x+=dx;y+=dy;
        return !!SetWindowPos(hwnd,nullptr,x,y,0,0,SWP_NOSIZE|SWP_NOACTIVATE|SWP_NOZORDER);
    }
};
