#pragma once

enum class Mode { Auto, Five, Week };
enum class State { Visible, Missing, Conflict, Choose };
struct Result { State state; Mode period; int percent; };

namespace qr_parse {
// 仅处理“用量”按钮上的短描述。把拉丁字母转成小写，并归一化空格。
inline bool normalize(const wchar_t* src, wchar_t (&buf)[257]) {
    if (!src) return false;
    unsigned n = 0;
    bool space = false;
    for (unsigned i = 0; src[i]; ++i) {
        if (i == 256) return false;
        wchar_t ch = src[i];
        if (ch == L' ' || (ch >= 9 && ch <= 13) || ch == 0xa0 ||
            ch == 0x202f || ch == 0x3000 || (ch >= 0x2000 && ch <= 0x200a)) {
            space = (n != 0);
            continue;
        }
        if (space) buf[n++] = L' ';
        space = false;
        if (ch >= L'A' && ch <= L'Z') ch += L'a' - L'A';
        buf[n++] = ch;
    }
    buf[n] = 0;
    return n != 0;
}

// 仅完整匹配时移动指针，不搜索任意子串。
inline bool eat(const wchar_t*& p, const wchar_t* token) {
    const wchar_t* q = p;
    while (*token) if (*q++ != *token++) return false;
    p = q;
    return true;
}
inline void blank(const wchar_t*& p) { if (*p == L' ') ++p; }
inline bool separator(wchar_t c) { return c == L' ' || c == L'_' || c == L'-'; }

inline Mode plan(const wchar_t* p) {
    if (eat(p,L"套餐") || eat(p,L"方案") || eat(p,L"plan")) {
        blank(p);
        if (!eat(p,L":") && !eat(p,L"：")) return Mode::Auto;
        blank(p);
    }
    if (eat(p,L"chatgpt")) {
        if (!separator(*p)) return Mode::Auto;
        ++p;
    }
    if (eat(p,L"plus")) return *p ? Mode::Auto : Mode::Five;
    if (!eat(p,L"pro")) return Mode::Auto;
    if (!*p) return Mode::Week;
    if (separator(*p)) ++p;
    if ((eat(p,L"lite") || eat(p,L"max") || eat(p,L"100") ||
         eat(p,L"200") || eat(p,L"500")) && !*p) return Mode::Week;
    return Mode::Auto;
}

// 直接比较十进制原值，先剔除小数末尾的零，再检查冲突，最后才四舍五入。
struct Number {
    int whole = 0;
    const wchar_t* frac = nullptr;
    int digits = 0;
    int rounded() const { return whole + (digits && *frac >= L'5'); }
    bool equals(const Number& other) const {
        if (whole != other.whole || digits != other.digits) return false;
        for (int i = 0; i < digits; ++i) if (frac[i] != other.frac[i]) return false;
        return true;
    }
};
struct Window {
    Number value;
    bool present = false, conflict = false;
    void add(const Number& n) {
        if (n.whole > 100 || (n.whole == 100 && n.digits)) return;
        if (present && !value.equals(n)) conflict = true;
        else { present = true; value = n; }
    }
};
inline bool digit(wchar_t c) { return c >= L'0' && c <= L'9'; }
inline bool percent(const wchar_t*& p, Number& n) {
    if (!digit(*p)) return false;
    for (unsigned i = 0; i < 3 && digit(*p); ++i) {
        n.whole = n.whole * 10 + (*p++ - L'0');
    }
    if (eat(p,L".")) {
        if (!digit(*p)) return false;
        n.frac = p;
        while (digit(*p)) ++p;
        n.digits = static_cast<int>(p - n.frac);
        while (n.digits && n.frac[n.digits - 1] == L'0') --n.digits;
    }
    blank(p);
    return eat(p,L"%") || eat(p,L"％");
}

struct Reading { Mode period; Number value; };
inline bool sentence(const wchar_t*& p, Reading& out) {
    bool english = false;
    if (eat(p,L"weekly ")) {
        english = true;
        out.period = Mode::Week;
    } else if (eat(p,L"每周") || eat(p,L"每週") || eat(p,L"本周")) {
        out.period = Mode::Week;
    } else if (eat(p,L"5")) {
        out.period = Mode::Five;
        blank(p);
        if (*p == L'h' || *p == L'-') {
            english = true;
            eat(p,L"-");
            if (!eat(p,L"hours ") && !eat(p,L"hour ") && !eat(p,L"h ")) return false;
        } else {
            if (eat(p,L"个") || eat(p,L"個")) blank(p);
            if (!eat(p,L"小时") && !eat(p,L"小時")) return false;
        }
    } else return false;
    if (english) {
        if (!eat(p,L"usage") && !eat(p,L"limit") && !eat(p,L"quota")) return false;
    } else if (!eat(p,L"使用量") && !eat(p,L"用量") && !eat(p,L"限额") &&
               !eat(p,L"限額") && !eat(p,L"额度") && !eat(p,L"額度") && !eat(p,L"上限")) {
        return false;
    }
    blank(p);
    if (*p == L'·' || *p == L'•' || *p == L':' || *p == L'：' ||
        *p == L',' || *p == L'，' || (*p == L'-' && p[1] == L' ')) { ++p; blank(p); }
    if (english) {
        return percent(p,out.value) && (eat(p,L" left") || eat(p,L" remaining"));
    }
    if (!eat(p,L"剩余") && !eat(p,L"剩餘") && !eat(p,L"还剩") && !eat(p,L"還剩")) return false;
    blank(p);
    return percent(p,out.value);
}

// 一个字段只接受一条或两条完整的剩余额度描述，有额外文字时整条跳过。
inline void collect(const wchar_t* p, Window& five, Window& week) {
    Reading readings[2]{};
    int count = 0;
    while (*p) {
        if (count == 2 || !sentence(p,readings[count])) return;
        ++count;
        if (!*p) break;
        if (eat(p,L".")) {
            if (*p && *p != L' ') return;
        } else if (!eat(p,L"。")) return;
        blank(p);
    }
    for (int i = 0; i < count; ++i) {
        const auto& r = readings[i];
        (r.period == Mode::Five ? five : week).add(r.value);
    }
}
} // namespace qr_parse

inline Result parseQuota(Mode mode, const wchar_t* description, const wchar_t* help,
                         const wchar_t* legacy) {
    using namespace qr_parse;
    const wchar_t* fields[] = { description, help, legacy };
    wchar_t text[3][257];
    Window five, week;
    Mode hint = Mode::Auto;
    for (int i = 0; i < 3; ++i) {
        if (!normalize(fields[i], text[i])) continue;
        Mode h = plan(text[i]);
        if (h == Mode::Auto) collect(text[i],five,week);
        else if (mode == Mode::Auto) {
            if (hint != Mode::Auto && hint != h) return {State::Conflict,Mode::Auto,0};
            hint = h;
        }
    }
    if (mode == Mode::Auto) mode = hint;
    if (mode == Mode::Auto) {
        if (five.conflict || week.conflict) return {State::Conflict,Mode::Auto,0};
        if (five.present && week.present) return {State::Choose,Mode::Auto,0};
        if (!five.present && !week.present) return {State::Missing,Mode::Auto,0};
        mode = five.present ? Mode::Five : Mode::Week;
    }
    const Window& selected = mode == Mode::Five ? five : week;
    if (selected.conflict) return {State::Conflict,mode,0};
    if (!selected.present) return {State::Missing,mode,0};
    return {State::Visible,mode,selected.value.rounded()};
}
