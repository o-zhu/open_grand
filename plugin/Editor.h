#pragma once
#include "Marks.h"

// Keep the still at its native resolution. The meter and keys invalidate only
// their own small regions. No rendering work is scheduled by the audio thread.
class GrandEditor final : public juce::AudioProcessorEditor, private juce::Timer
{
    using G = juce::Graphics;
    using C = juce::Colour;
    using S = juce::String;
    using APVTS = juce::AudioProcessorValueTreeState;
    static inline const C ink{0xff151312}, ivory{0xfff4eee2}, gold{0xffedc58b}, ash{0xffb5aea4};

    static juce::Font font(float h, float tracking = 0.f)
    {
        return juce::Font(juce::FontOptions(h)).withExtraKerningFactor(tracking);
    }

    struct Finish final : juce::LookAndFeel_V4
    {
        Finish()
        {
            setColour(juce::ComboBox::textColourId, ivory);
            setColour(juce::PopupMenu::backgroundColourId, C(0xff262321));
            setColour(juce::PopupMenu::textColourId, ivory);
            setColour(juce::PopupMenu::highlightedBackgroundColourId, gold);
            setColour(juce::PopupMenu::highlightedTextColourId, ink);
            setColour(juce::Slider::textBoxTextColourId, gold);
            setColour(juce::Slider::textBoxOutlineColourId, juce::Colours::transparentBlack);
            setColour(juce::TextEditor::backgroundColourId, ink);
            setColour(juce::TextEditor::focusedOutlineColourId, gold);
            setColour(juce::TextButton::textColourOffId, ash);
        }

        juce::Font getPopupMenuFont() override { return font(16); }
        juce::Font getComboBoxFont(juce::ComboBox&) override { return font(16); }
        juce::Font getTextButtonFont(juce::TextButton&, int) override { return font(14); }

        void drawButtonBackground(G& g, juce::Button& b, const C&, bool over, bool pressed) override
        {
            auto rect = b.getLocalBounds().toFloat().reduced(.5f);
            g.setColour(gold.withAlpha(pressed ? .19f : (over ? .1f : .02f)));
            g.fillRoundedRectangle(rect, 5);
            g.setColour(gold.withAlpha(over ? .55f : .23f));
            g.drawRoundedRectangle(rect, 5, 1);
        }

        void drawComboBox(G& g, int w, int h, bool pressed, int, int, int, int, juce::ComboBox& b) override
        {
            auto rect = b.getLocalBounds().toFloat().reduced(.5f);
            g.setColour(C(0xff2b2825));
            g.fillRoundedRectangle(rect, 5);
            g.setColour(gold.withAlpha(pressed || b.isMouseOver(true) ? .7f : .3f));
            g.drawRoundedRectangle(rect, 5, 1);
            g.setColour(gold);
            const auto x = float(w - 17), y = h * .5f;
            g.drawLine(x-4,y-2,x,y+2,1.5f);
            g.drawLine(x,y+2,x+4,y-2,1.5f);
        }

        void positionComboBoxText(juce::ComboBox& b, juce::Label& l) override
        {
            l.setBounds(9, 0, b.getWidth()-37, b.getHeight());
            l.setFont(getComboBoxFont(b));
        }

        void drawRotarySlider(G& g, int x, int y, int w, int h, float t,
                              float start, float end, juce::Slider& knob) override
        {
            const auto cx = x + w*.5f, cy = y + h*.5f + 3.f;
            const float r = juce::jmin(w,h)*.5f - 6, angle = start + t*(end-start);
            const auto accent = knob.isMouseOverOrDragging() ? ivory : gold;
            auto arc = [&](float a, float b, C c)
            {
                juce::Path path;
                path.addCentredArc(cx,cy,r,r,0,a,b,true);
                g.setColour(c);
                g.strokePath(path, juce::PathStrokeType(2.3f, juce::PathStrokeType::curved,
                                                       juce::PathStrokeType::rounded));
            };
            arc(start, end, C(0xff514b45));
            arc(knob.getMinimum() == -1 ? .5f*(start+end) : start, angle, accent);
            auto face = juce::Rectangle<float>(2*r-14,2*r-14).withCentre({cx,cy});
            g.setColour(C(0x99000000));
            g.fillEllipse(face.translated(0,3).expanded(1));
            g.setGradientFill({C(0xff847e74),cx,face.getY(),C(0xff302e2c),cx,face.getBottom(),false});
            g.fillEllipse(face);
            g.setGradientFill({C(0xff45423e),cx,face.getY(),C(0xff211f1d),cx,face.getBottom(),false});
            g.fillEllipse(face.reduced(1.2f));
            g.setColour(accent);
            g.drawLine(juce::Line<float>::fromStartAndAngle({cx,cy},r-10,angle)
                       .withShortenedStart(r-23), 2.5f);
        }
    } finish;

    struct Keys final : juce::MidiKeyboardComponent
    {
        bool hostHeld[128]{};
        explicit Keys(juce::MidiKeyboardState& stateToUse)
            : MidiKeyboardComponent(stateToUse, horizontalKeyboard)
        {
            setAvailableRange(21,108);
            setScrollButtonsVisible(false);
            setWantsKeyboardFocus(juce::JUCEApplicationBase::isStandaloneApp());
            setKeyPressBaseOctave(5);
            setKeyWidth(16);
            setBlackNoteLengthProportion(.62f);
            setBlackNoteWidthProportion(.63f);
            setVelocity(1.f,true);
            setColour(whiteNoteColourId, ink);
        }

        bool keyStateChanged(bool pressed) override
        {
            setVelocity(.68f,true);
            auto handled=juce::MidiKeyboardComponent::keyStateChanged(pressed);
            setVelocity(1.f,true);
            return handled;
        }

        void drawWhiteNote(int midi, G& g, juce::Rectangle<float> a, bool down, bool over, C, C) override
        {
            down = down || hostHeld[midi];
            a = a.withTrimmedRight(.9f);
            C base = down ? gold : (over ? C(0xfffff3d6) : ivory);
            g.setColour(base.darker(.36f));
            g.fillRoundedRectangle(a,2);
            g.setGradientFill({base.darker(.26f),0,0,base,0,a.getCentreY(),false});
            g.fillRoundedRectangle(a.withTrimmedBottom(down ? 1.f : 4.f),2);
            if (midi%12 == 0)
            {
                g.setFont(font(10.5f));
                g.setColour(C(0xff645e55));
                g.drawText("C" + S(midi/12-1), a.removeFromBottom(25), juce::Justification::centred);
            }
        }

        void drawBlackNote(int midi, G& g, juce::Rectangle<float> a, bool down, bool over, C) override
        {
            down = down || hostHeld[midi];
            g.setColour(C(0x44000000));
            g.fillRoundedRectangle(a.translated(1,2),2);
            g.setColour(down ? gold.darker(.5f) : C(0xff090909));
            g.fillRoundedRectangle(a,2);
            g.setGradientFill({down ? gold : C(0xff141313),0,0,
                               down ? gold : (over ? C(0xff746659) : C(0xff444240)),0,a.getBottom(),false});
            g.fillRoundedRectangle(a.reduced(1,0).withTrimmedBottom(down ? 2.f : 5.f),1.5f);
        }
    };

    struct Preset { const char* name; float values[5]; };
    static constexpr Preset library[] = {
        {"Concert Grand", { 0,100,100,10, 0}},
        {"Close Studio",  { 0,  0, 82, 0, 0}},
        {"Felt & Wood",   {-.78f, 19, 68,16, 0}},
        {"Recital Hall",  {-.25f, 73,112, 9,-1}},
        {"Bright Pop",    { .68f, 12, 88, 4,-2}},
        {"Wide Nocturne", {-.48f,100,138,26,-3}},
    };
    static constexpr const char* ids[] = {"tone","room","width","pedal","gain"};
    static constexpr const char* labels[] = {"TONE","ROOM","WIDTH","PEDAL","OUTPUT"};
    Processor& p;
    juce::Image still;
    Keys keys;
    struct Link final : juce::TextButton
    {
        juce::Path mark;
        Link(const juce::String& title, const juce::String& address, const char* path)
            : TextButton(title), mark(juce::Drawable::parseSVGPath(path))
        {
            setMouseCursor(juce::MouseCursor::PointingHandCursor);
            setName(title + " (opens browser)");
            setTitle(title);
            setTooltip(title + " (opens browser)");
            onClick = [address]{ juce::URL(address).launchInDefaultBrowser(); };
        }
        void paintButton(G& g, bool over, bool pressed) override
        {
            auto box=getLocalBounds().toFloat().reduced(.5f);
            g.setColour(ink.withAlpha(pressed ? .96f : .76f));
            g.fillRoundedRectangle(box,5);
            g.setColour(gold.withAlpha(over ? .78f : .33f));
            g.drawRoundedRectangle(box,5,1);
            g.setColour(over ? ivory : gold);
            const auto bounds = getLocalBounds().toFloat().withSizeKeepingCentre(20,20);
            g.fillPath(mark,mark.getTransformToScaleToFit(bounds,true));
        }
    };
    Link github{"GitHub","https://github.com/o-zhu/open_grand",Marks::github};
    Link support{"Ko-fi","https://ko-fi.com/oliverzhu",Marks::kofi};
    juce::TextButton stop{"All notes off"};
    juce::ComboBox preset, touch, cpu;
    juce::Slider knobs[5];
    std::unique_ptr<APVTS::SliderAttachment> bindings[5];
    std::unique_ptr<APVTS::ComboBoxAttachment> touchBinding, cpuBinding;
    float level = 0;
    juce::Rectangle<int> meter {37, 221, 223, 6};

    void timerCallback() override
    {
        const auto next = p.peak.load(std::memory_order_relaxed);
        if (next != level)
        {
            level = next;
            repaint(meter);
        }

        for (int midi=21; midi<=108; ++midi)
        {
            const bool held = p.held(midi);
            if (keys.hostHeld[midi] != held)
            {
                keys.hostHeld[midi] = held;
                keys.repaint(keys.getRectangleForKey(midi).getSmallestIntegerContainer().expanded(2));
            }
        }

        int match = 0;
        for (int i=0; i<int(std::size(library)); ++i)
        {
            int j=0;
            while (j<5 && std::abs(knobs[j].getValue()-library[i].values[j])<.001) ++j;
            if (j==5) { match = i+1; break; }
        }
        if (preset.getSelectedId()!=match && !preset.isPopupActive())
            preset.setSelectedId(match,juce::dontSendNotification);
    }

public:
    explicit GrandEditor(Processor& owner)
        : AudioProcessorEditor(&owner), p(owner),
          still(juce::ImageCache::getFromMemory(BinaryData::EbonyGrand_png,BinaryData::EbonyGrand_pngSize)),
          keys(p.keys)
    {
        setOpaque(true);
        setLookAndFeel(&finish);
        for (int i=0; i<5; ++i)
        {
            auto& k = knobs[i];
            addAndMakeVisible(k);
            k.setName(labels[i]);
            k.setSliderStyle(juce::Slider::RotaryHorizontalVerticalDrag);
            k.setRotaryParameters(3.9f,8.66637f,true);
            k.setTextBoxStyle(juce::Slider::TextBoxBelow,false,96,24);
            k.setBounds(26+166*i, 301,168,120);
            bindings[i] = std::make_unique<APVTS::SliderAttachment>(p.state,ids[i],k);
            k.textFromValueFunction = [i](double v)
            {
                if (i==4) return (v>.05 ? "+" : "") + S(std::abs(v)<.05 ? 0. : v,1) + " dB";
                auto n = juce::roundToInt(i==0 ? 100*v : v);
                if (i==0) return (n>0 ? "+" : "") + S(n);
                return S(n) + "%";
            };
            k.valueFromTextFunction = [i](const S& v){ return v.getDoubleValue() / (i==0 ? 100. : 1.); };
            k.updateText();
        }

        addAndMakeVisible(preset);
        preset.setName("Preset");
        preset.setTextWhenNothingSelected("Custom");
        for (int i=0; i<int(std::size(library)); ++i) preset.addItem(library[i].name,i+1);
        preset.setBounds(37,148,160,38);
        preset.onChange = [this]
        {
            int n = preset.getSelectedId()-1;
            if (n<0) return;
            for (int i=0; i<5; ++i)
            {
                auto* param = p.state.getParameter(ids[i]);
                param->beginChangeGesture();
                param->setValueNotifyingHost(param->convertTo0to1(library[n].values[i]));
                param->endChangeGesture();
            }
        };
        addAndMakeVisible(touch);
        touch.setName("Touch");
        touch.addItemList({"Balanced","Gentle","Linear","Original"},1);
        touch.setBounds(209,148,125,38);
        touchBinding = std::make_unique<APVTS::ComboBoxAttachment>(p.state,"touch",touch);
        addAndMakeVisible(cpu);
        cpu.setName("CPU Mode");
        cpu.addItemList({"Eco","Balanced","Full"},1);
        cpu.setBounds(346,148,125,38);
        cpuBinding = std::make_unique<APVTS::ComboBoxAttachment>(p.state,"cpu",cpu);
        addAndMakeVisible(github);
        addAndMakeVisible(support);
        github.setBounds(395,209,34,30);
        support.setBounds(437,209,34,30);
        addAndMakeVisible(stop);
        stop.setBounds(278,209,101,30);
        stop.onClick = [this]{ p.panic(); };
        addAndMakeVisible(keys);
        keys.setBounds(26,443,832,81);
        setSize(884,544);
        timerCallback();
        startTimerHz(24);
    }

    ~GrandEditor() override
    {
        stopTimer();
        p.keys.allNotesOff(1);
        setLookAndFeel(nullptr);
    }

    void paint(G& g) override
    {
        g.fillAll(ink);
        {
            juce::Graphics::ScopedSaveState save(g);
            g.reduceClipRegion(0,0,884,262);
            // Keep the full piano and its floor shadow in the header.
            g.setImageResamplingQuality(juce::Graphics::highResamplingQuality);
            g.drawImage(still,juce::Rectangle<float>(455,0,449.14f,262));
            g.setGradientFill({ink,455,0,ink.withAlpha(0.f),555,0,false});
            g.fillRect(455,0,100,262);
            g.setColour(gold);
            for (int i=0; i<6; ++i)
                g.drawLine(38,83,69+i*2,56+i*5,1.25f);
            g.setColour(ivory);
            g.setFont(juce::Font(juce::FontOptions("Georgia",54.f,juce::Font::plain)));
            const int titleX = 94 + juce::GlyphArrangement::getStringWidthInt(g.getCurrentFont(),"Open ");
            g.drawSingleLineText("Open",94,85);
            g.setColour(gold);
            g.setFont(juce::Font(juce::FontOptions("Georgia",54.f,juce::Font::italic)));
            g.drawSingleLineText("Grand",titleX,85);
            g.setColour(ash);
            g.setFont(font(12,.15f));
            g.drawSingleLineText("PRESET",37,137);
            g.drawSingleLineText("TOUCH",209,137);
            g.drawSingleLineText("CPU",346,137);
            g.setColour(C(0xff393532));
            g.fillRoundedRectangle(meter.toFloat(),2);
            float db = juce::Decibels::gainToDecibels(level,-60.f);
            g.setColour(db > -.5f ? C(0xffee8768) : gold);
            g.fillRoundedRectangle(meter.toFloat().withWidth(meter.getWidth()*juce::jlimit(0.f,1.f,1+db/60)),2);
        }
        g.setGradientFill({C(0xff2a2826),0,262,C(0xff1b1918),0,437,false});
        g.fillRect(0,262,884,175);
        g.setColour(C(0xff514943));
        g.drawHorizontalLine(262,0,884);
        g.setFont(font(13,.14f));
        for (int i=0; i<5; ++i)
        {
            g.setColour(ivory);
            g.drawText(labels[i],26+166*i,280,168,22,juce::Justification::centred);
            g.setColour(C(0xff393632));
            if (i>0) g.drawVerticalLine(27+166*i,286,412);
        }
        g.setColour(C(0xff843d34));
        g.fillRect(26,440,832,3);
    }
};
