// 离线测试，不捕获屏幕、不创建客户端窗口。可选第一个参数为输出 BMP 路径。
#ifndef UNICODE
#define UNICODE
#endif
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include "../src/paint.h"

namespace {
constexpr int values[] = {0, 9, 95, 100};
constexpr int scales[] = {100, 125, 150};
constexpr COLORREF colors[] = {RGB(247,248,250), RGB(24,27,32)};

// 与实际窗口一致，先换算按钮高度，再以整数半径定位圆心。
int badgeSize(int scale) { return 2 * MulDiv(MulDiv(36,scale,100),10,36); }

int channel(DWORD p, int bit) { return (p >> bit) & 255; }
DWORD asDib(COLORREF c) { return RGB(GetBValue(c),GetGValue(c),GetRValue(c)); }

// 以真实墨迹的外接边界衡量偏移，不用字体度量值代替。
bool inspect(const Canvas& img, COLORREF bg, bool dark, int value, const char*& error) {
    const int n = img.side;
    const DWORD paper = asDib(bg);
    int x0=n, y0=n, x1=-1, y1=-1, ink=0, peak=0, antialias=0, bare=0;
    for (int y=0; y<n; ++y) for (int x=0; x<n; ++x) {
        const DWORD p = img.px[y*n+x];
        const int a = channel(p,24);
        const int dx = abs(2*x+1-n), dy = abs(2*y+1-n);
        // 用整像素方格到圆心的最远、最近距离验证蒙版，独立于绘制的采样算法。
        const int far2 = (dx+1)*(dx+1)+(dy+1)*(dy+1);
        const int near2 = (dx-1)*(dx-1)+(dy-1)*(dy-1);
        if (near2 >= n*n && p != 0) { error="圆外残留"; return false; }
        if (far2 <= n*n && a != 255) { error="遮罩内漏底"; return false; }
        if (channel(img.px[(n-1-y)*n+n-1-x],24) != a) { error="遮罩不对称"; return false; }
        if (a > 0 && a < 255) ++antialias;
        for (int k=0; k<24; k+=8) {
            if (channel(p,k)>a) { error="颜色未预乘透明度"; return false; }
        }
        if (a != 255) continue;
        if ((p & 0xffffffu) == paper) ++bare;
        const int delta = (channel(p,8)-channel(paper,8)) * (dark?1:-1);
        if (delta < -1) { error="字色与明暗主题不符"; return false; }
        if (delta < 48) continue;
        if (delta > peak) peak=delta;
        ++ink;
        if (x<x0) x0=x;
        if (x>x1) x1=x;
        if (y<y0) y0=y;
        if (y>y1) y1=y;
    }
    if (!antialias || bare<n*n/4) { error="蒙版边缘或底色错误"; return false; }
    if (ink<n*n/24 || peak<125) { error="有效墨迹或对比度不足"; return false; }
    if (x0<1 || y0<1 || x1>=n-1 || y1>=n-1) { error="墨迹被截断"; return false; }
    if (abs(x0+x1+1-n)>2 || abs(y0+y1+1-n)>2) { error="墨迹中心偏差超过一像素"; return false; }
    if ((x1-x0+1)*100 < n*(value<10?22:55) || (y1-y0+1)*100 < n*32) {
        error="字形尺寸不足"; return false;
    }
    if (value<10 && (x1-x0+1)*100>n*60) { error="单个数字过宽"; return false; }
    return true;
}

// 用独立模拟的外环、菱形背景合成预乘 BGRA，再以原尺寸和四倍最近邻展示同一份像素。
void stamp(Canvas& sheet, int cx, int cy, int zoom, const Canvas& img, COLORREF bg, bool dark) {
    const int n=img.side, r=n/2;
    const DWORD paper=asDib(bg), arc=dark?0xbec4cd:0x626974;
    for (int y=-n*2/3; y<n*2/3; ++y) for (int x=-n*2/3; x<n*2/3; ++x) {
        int covered=0;
        for (int j=0; j<4; ++j) for (int i=0; i<4; ++i) {
            int dx=x*8+2*i+1, dy=y*8+2*j+1;
            int d=dx*dx+dy*dy;
            if (d>=16*n*n && d*25<=576*n*n) ++covered;
        }
        if (abs(2*x+1)+abs(2*y+1)<n/2) covered=16;
        DWORD pixel=(x>=-r && x<r && y>=-r && y<r)?img.px[(y+r)*n+x+r]:0;
        int alpha=channel(pixel,24);
        DWORD rgb=0;
        for (int k=0; k<24; k+=8) {
            int under=(channel(paper,k)*(16-covered)+channel(arc,k)*covered+8)/16;
            int v=channel(pixel,k)+(under*(255-alpha)+127)/255;
            rgb |= (DWORD)(v>255?255:v)<<k;
        }
        for (int j=0; j<zoom; ++j) for (int i=0; i<zoom; ++i) {
            int xx=cx+x*zoom+i, yy=cy+y*zoom+j;
            if (xx>=0 && xx<sheet.side && yy>=0 && yy<sheet.side) sheet.px[yy*sheet.side+xx]=rgb;
        }
    }
}

bool matrix(const char* path) {
    constexpr int width=1008, head=64, row=156, height=head+6*row;
    Canvas sheet(width);
    if (!sheet.old || !sheet.px) return false;
    for (int y=0; y<height; ++y) {
        DWORD c=y<head?0xe6ebf0:asDib(colors[(y-head)/(row*3)]);
        if (y>=head && (y-head)%row==0) c=0x969da6;
        for (int x=0; x<width; ++x) sheet.px[y*width+x]=c;
    }
    for (int i=0; i<6; ++i) for (int col=0; col<4; ++col) {
        int theme=i/3, x=144+216*col, y=head+i*row+row/2;
        Canvas badge(badgeSize(scales[i%3]));
        if (!badge.text(values[col],colors[theme])) return false;
        stamp(sheet,x+30,y,1,badge,colors[theme],theme!=0);
        stamp(sheet,x+134,y,4,badge,colors[theme],theme!=0);
    }
    HFONT font=CreateFontW(-18,0,0,0,FW_SEMIBOLD,0,0,0,DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,ANTIALIASED_QUALITY,DEFAULT_PITCH,L"Microsoft YaHei UI");
    if (!font) return false;
    HGDIOBJ prev=SelectObject(sheet.dc,font);
    SetBkMode(sheet.dc,TRANSPARENT);
    SetTextColor(sheet.dc,RGB(32,45,58));
    SetTextAlign(sheet.dc,TA_CENTER|TA_TOP);
    TextOutW(sheet.dc,72,20,L"原图与四倍",5);
    wchar_t label[32];
    for (int col=0; col<4; ++col) {
        int len=wsprintfW(label,L"%d",values[col]);
        TextOutW(sheet.dc,252+col*216,20,label,len);
    }
    for (int i=0; i<6; ++i) {
        SetTextColor(sheet.dc,i<3?RGB(32,45,58):RGB(237,239,243));
        int len=wsprintfW(label,L"%s %d%%",i<3?L"浅色":L"深色",scales[i%3]);
        TextOutW(sheet.dc,72,head+i*row+row/2-12,label,len);
    }
    SelectObject(sheet.dc,prev);
    DeleteObject(font);
    GdiFlush();
    BITMAPFILEHEADER file{};
    BITMAPINFOHEADER info{};
    file.bfType=0x4d42;
    file.bfOffBits=sizeof(file)+sizeof(info);
    info.biSize=sizeof(info);
    info.biWidth=width;
    info.biHeight=-height;
    info.biPlanes=1;
    info.biBitCount=32;
    info.biCompression=BI_RGB;
    info.biSizeImage=width*height*4;
    file.bfSize=file.bfOffBits+info.biSizeImage;
    FILE* output=fopen(path,"wb");
    if (!output) return false;
    bool ok=fwrite(&file,sizeof(file),1,output)==1 && fwrite(&info,sizeof(info),1,output)==1 &&
            fwrite(sheet.px,info.biSizeImage,1,output)==1;
    return fclose(output)==0 && ok;
}
} // namespace

int main(int argc, char** argv) {
    if (argc>2) { fprintf(stderr,"用法：paint_test.exe [预览.bmp]\n"); return 2; }
    {
        Canvas warm(20);
        if (!warm.text(95,colors[0]) || warm.text(-1,colors[0]) || warm.text(101,colors[1])) {
            fprintf(stderr,"画布初始化或无效读数检查失败\n"); return 1;
        }
    }
    GdiFlush();
    DWORD before=GetGuiResources(GetCurrentProcess(),GR_GDIOBJECTS);
    int tests=0, failed=0;
    for (int bg=0; bg<2; ++bg) for (int scale : scales) for (int value : values) {
        Canvas img(badgeSize(scale));
        const char* error="图像生成失败";
        ++tests;
        if (!img.text(value,colors[bg]) || !inspect(img,colors[bg],bg!=0,value,error)) {
            ++failed;
            fprintf(stderr,"失败：主题 %d，倍率 %d%%，数字 %d，%s\n",bg,scale,value,error);
        }
    }
    for (int i=0; i<256; ++i) {
        Canvas frame(badgeSize(scales[i%3]));
        if (!frame.text(i%101,colors[i%2])) { fprintf(stderr,"重复绘制失败\n"); return 1; }
    }
    if (argc==2 && !matrix(argv[1])) { fprintf(stderr,"生成 BMP 失败\n"); return 1; }
    GdiFlush();
    DWORD after=GetGuiResources(GetCurrentProcess(),GR_GDIOBJECTS);
    printf("像素检查 %d/%d 通过，另重复绘制 256 次。GDI 对象数 %lu -> %lu。\n",
           tests-failed,tests,before,after);
    if (after>before) { fprintf(stderr,"GDI 对象未完全释放\n"); return 1; }
    return failed ? 1 : 0;
}
