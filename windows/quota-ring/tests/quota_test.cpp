// 纯离线测试。直接调用产品解析函数，无桌面、网络或账号依赖。
#include "../src/quota.h"
#include <stdio.h>

static int checks, failures;
static void expect(const char* name, Result got, State state, Mode period, int percent = 0) {
    ++checks;
    if (got.state == state && got.period == period && got.percent == percent) return;
    ++failures;
    fprintf(stderr, "失败 %d %s，实际状态 %d，周期 %d，数值 %d\n",
            checks, name, int(got.state), int(got.period), got.percent);
}

int main() {
    constexpr Mode a = Mode::Auto, w = Mode::Week, f = Mode::Five;
    constexpr State ok = State::Visible, no = State::Missing,
                    conflict = State::Conflict, ask = State::Choose;
    const wchar_t *cn = L"5 小时用量：剩余 13%。每周用量：剩余 97%。";
    const wchar_t *tw = L"5 小時使用量：剩餘 0%。每週使用量：剩餘 100%";
    const wchar_t *en = L"5-hour usage: 91% left. Weekly usage: 17% left";
    const wchar_t *week = L"每周用量：剩余 95%";
    const wchar_t *five = L"5 小时限额 · 剩余 31%";
    const wchar_t *same = L"Weekly limit · 95.00% left";
    const wchar_t *other = L"每周限额 · 剩余 12%";
    expect("全空",parseQuota(a,nullptr,nullptr,nullptr),no,a);
    expect("单独空格",parseQuota(a,L"",L" \t ",L"　"),no,a);
    expect("简中单周",parseQuota(a,week,nullptr,nullptr),ok,w,95);
    expect("繁中单周",parseQuota(a,nullptr,L"每週用量：剩餘 16％。",nullptr),ok,w,16);
    expect("英文单周",parseQuota(a,nullptr,nullptr,L"Weekly usage: 88% left."),ok,w,88);
    expect("只有五小时",parseQuota(a,five,nullptr,nullptr),ok,f,31);
    expect("简中双周期",parseQuota(a,cn,nullptr,nullptr),ask,a);
    expect("繁中零值",parseQuota(f,tw,nullptr,nullptr),ok,f,0);
    expect("繁中满值",parseQuota(w,tw,nullptr,nullptr),ok,w,100);
    expect("英文双周期",parseQuota(a,en,nullptr,nullptr),ask,a);
    expect("英文周值低",parseQuota(a,en,L"Pro",nullptr),ok,w,17);
    expect("英文周值低仍选五小时",parseQuota(a,en,nullptr,L"Plus"),ok,f,91);
    expect("简中周值高",parseQuota(a,cn,L"套餐：ChatGPT Pro 200",nullptr),ok,w,97);
    expect("简中周值高仍选五小时",parseQuota(a,cn,L"Plan: PLUS",nullptr),ok,f,13);
    expect("跨字段双周期",parseQuota(a,five,week,nullptr),ask,a);
    expect("反向排序",parseQuota(w,L"每周用量：剩余 25%。5 小时用量：剩余 99%。",nullptr,nullptr),ok,w,25);
    expect("固定周期覆盖套餐",parseQuota(w,cn,L"Plus",nullptr),ok,w,97);
    expect("手动模式忽略套餐冲突",parseQuota(f,en,L"Pro",L"Plus"),ok,f,91);
    expect("自动套餐冲突",parseQuota(a,cn,L"Plus",L"Pro"),conflict,a);
    expect("五小时缺失",parseQuota(f,week,nullptr,nullptr),no,f);
    expect("每周缺失",parseQuota(w,nullptr,five,nullptr),no,w);
    expect("识别 Plus 后不借周值",parseQuota(a,week,L"Plus",nullptr),no,f);
    expect("识别 Pro 后不借五小时",parseQuota(a,five,L"ChatGPT Pro",nullptr),no,w);
    expect("周值冲突",parseQuota(w,week,other,nullptr),conflict,w);
    expect("周值冲突颠倒",parseQuota(w,other,week,nullptr),conflict,w);
    expect("五小时冲突",parseQuota(f,five,L"5 小时限额 · 剩余 95%",nullptr),conflict,f);
    expect("英文零值冲突",parseQuota(f,L"5h limit · 0% remaining",five,nullptr),conflict,f);
    expect("另一周期冲突",parseQuota(f,cn,other,nullptr),ok,f,13);
    expect("重复值合并",parseQuota(w,week,same,week),ok,w,95);
    expect("冲突消除自动恢复",parseQuota(a,week,same,nullptr),ok,w,95);
    expect("舍入前冲突",parseQuota(w,L"每周额度：剩余 95.001%",same,nullptr),conflict,w);
    expect("半数进位",parseQuota(w,L"Weekly usage: 16.50% left",nullptr,nullptr),ok,w,17);
    expect("接近半数",parseQuota(w,L"Weekly usage: 16.49999% left",nullptr,nullptr),ok,w,16);
    expect("零值无效误判防护",parseQuota(w,L"每周额度 · 还剩 0%",nullptr,nullptr),ok,w,0);
    expect("满额小数",parseQuota(w,L"每周额度 · 还剩 100.000%",nullptr,nullptr),ok,w,100);
    expect("大小写与特殊空格",parseQuota(a,L" 5-HOUR\tUSAGE: 1.5%\u00a0LEFT.\r\nWeekly usage: 93% Left. ",L"ChatGPT-Plus",nullptr),ok,f,2);

    const wchar_t* pro[] = {L"Pro Lite",L"PROMAX",L"ChatGPT_Pro_100",L"Pro 500",L"pro-200"};
    for (auto p : pro) expect("个人 Pro 档",parseQuota(a,p,cn,nullptr),ok,w,97);
    const wchar_t* unknown[] = {L"pluspro",L"edu_plus",L"self_serve_business_prolite",
                                L"Pro 300",L"Plus team",L"ChatGPT Pro subscription"};
    for (auto p : unknown) expect("不按字符串片段猜套餐",parseQuota(a,cn,p,nullptr),ask,a);
    const wchar_t* invalid[] = {
        L"每周额度：剩余 100.00000000001%",L"Weekly usage: 999% left",L"每周额度：剩余 -5%",
        L"Weekly usage -5% left",L"Weekly usage: NaN% left",L"5-hour usage: 0.1e2% left",
        L"每周额度：已用 55%",L"Weekly quota 86% used",L"每周用量：剩余 12",
        L"Weekly usage: 33% left. 5-hour usage: 85% used",L"每周用量：剩余 23%。其他提示",
        L"每周用量：剩余 23%。每周用量：剩余 23%。每周用量：剩余 23%。",
        L"上下文用量：剩余 42%",L"Luna Reserve: 77% left",L"Weekly usage: 45.% left"
    };
    for (auto raw : invalid) expect("拒绝异常描述",parseQuota(a,raw,nullptr,nullptr),no,a);
    wchar_t longInput[258];
    for (int i = 0; i < 257; ++i) longInput[i] = L' ';
    longInput[257] = 0;
    expect("超长输入不影响其他字段",parseQuota(a,longInput,five,nullptr),ok,f,31);
    printf("额度解析共 %d 项，通过 %d 项，失败 %d 项。\n",checks,checks-failures,failures);
    return failures ? 1 : 0;
}
