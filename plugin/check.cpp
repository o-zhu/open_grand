#include <juce_audio_utils/juce_audio_utils.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <stdexcept>

static void check(bool ok, const char* what) {
    if (!ok) throw std::runtime_error(what);
}

static juce::AudioProcessorParameter* findParam(juce::AudioProcessor& p, const char* name) {
    for (auto* param : p.getParameters())
        if (param->getName(64) == name) return param;
    return nullptr;
}

static juce::AudioProcessorParameter* findParamById(juce::AudioProcessor& p, const char* id) {
    for (auto* param : p.getParameters())
        if (auto* wp = dynamic_cast<juce::AudioProcessorParameterWithID*>(param))
            if (wp->paramID == id) return param;
    return nullptr;
}

static void checkStaleReverb(int interimMode, const char* label) {
    std::unique_ptr<juce::AudioProcessor> proc(createPluginFilter());
    proc->prepareToPlay(48000, 96);
    auto* room = findParamById(*proc, "room");
    auto* cpu = findParamById(*proc, "cpu");
    check(room != nullptr && cpu != nullptr, "missing room/cpu param");
    room->setValueNotifyingHost(1.0f); // 100% room
    cpu->setValueNotifyingHost(1.0f);  // Full (2)

    juce::AudioBuffer<float> buf(2, 96);
    juce::MidiBuffer midi;

    // 1. Play MIDI 60 vel 120 for 100 ms (50 blocks of 96 frames @ 48 kHz)
    midi.addEvent(juce::MidiMessage::noteOn(1, 60, 120.f / 127.f), 0);
    proc->processBlock(buf, midi);
    for (int i = 1; i < 50; ++i) {
        midi.clear();
        proc->processBlock(buf, midi);
    }

    // 2. Release MIDI 60 and switch cpu to interimMode (Balanced=1 or Eco=0)
    midi.clear();
    midi.addEvent(juce::MidiMessage::noteOff(1, 60), 0);
    cpu->setValueNotifyingHost(float(interimMode) * 0.5f);
    proc->processBlock(buf, midi);

    // 3. Render 6 seconds (3000 blocks of 96 frames @ 48 kHz)
    for (int i = 1; i < 3000; ++i) {
        midi.clear();
        proc->processBlock(buf, midi);
    }

    // 4. Switch cpu back to Full (2) and play MIDI 90 vel 1 at sample 0
    cpu->setValueNotifyingHost(1.0f);
    midi.clear();
    midi.addEvent(juce::MidiMessage::noteOn(1, 90, 1.f / 127.f), 0);
    proc->processBlock(buf, midi);

    const float firstSamplePeak = std::max(std::abs(buf.getSample(0, 0)), std::abs(buf.getSample(1, 0)));
    const float db = juce::Decibels::gainToDecibels(firstSamplePeak, -120.f);
    std::printf("Stale reverb check (%s): first sample peak = %.6g (%.1f dBFS)\n", label, firstSamplePeak, db);
    check(std::isfinite(firstSamplePeak) && firstSamplePeak < 1e-4f, label);
}

int main() {
    juce::ScopedJuceInitialiser_GUI gui;
    std::unique_ptr<juce::AudioProcessor> a(createPluginFilter()), b(createPluginFilter());
    for (auto* p : {a.get(), b.get()}) p->prepareToPlay(48000, 512);

    // Editor snapshot check
    {
        std::unique_ptr<juce::AudioProcessorEditor> editor(a->createEditor());
        auto image = editor->createComponentSnapshot(editor->getLocalBounds(), true, 2);
        juce::FileOutputStream out(juce::File::getCurrentWorkingDirectory().getChildFile("Editor.png"));
        out.setPosition(0);
        out.truncate();
        check(juce::PNGImageFormat().writeImageToStream(image, out), "PNG");
    }

    // Offset and instance isolation check
    juce::AudioBuffer<float> buf(2, 512);
    juce::MidiBuffer midi;
    midi.addEvent(juce::MidiMessage::noteOn(1, 60, 1.f), 13);
    a->processBlock(buf, midi);
    check(buf.getMagnitude(0, 13) == 0 && buf.getMagnitude(13, 499) > .001, "offset");
    b->processBlock(buf, midi);
    check(buf.getMagnitude(0, 512) == 0, "instance leak");

    // Parameter order check: original 6 parameters come first, CPU Mode is last (index 6)
    {
        const auto& params = a->getParameters();
        check(params.size() == 7, "param count");
        auto* cpu = findParamById(*a, "cpu");
        check(cpu != nullptr, "cpu param missing");
        check(params.getLast() == cpu, "cpu must be last parameter");
        // Original 6 parameters should all be before cpu
        for (const char* origId : {"gain", "tone", "room", "width", "pedal", "touch"}) {
            auto* op = findParamById(*a, origId);
            check(op != nullptr && params.indexOf(op) < 6, "original param shifted");
        }
        // Default CPU mode for new instances must be Balanced (index 1 -> 0.5 normalized)
        check(std::abs(cpu->getValue() - 0.5f) < .001f, "default cpu must be Balanced");
    }

    // State save/restore round-trip check (all parameters)
    juce::MemoryBlock data;
    for (auto* param : a->getParameters()) param->setValueNotifyingHost(.29f);
    a->getStateInformation(data);
    b->setStateInformation(data.getData(), int(data.getSize()));
    for (int i = 0; i < a->getParameters().size(); i++)
        check(std::abs(a->getParameters()[i]->getValue() - b->getParameters()[i]->getValue()) < .001, "state");

    // Legacy 6-parameter state check: removing <PARAM id="cpu"/> must load as Full (2 -> 1.0f)
    {
        juce::MemoryBlock fullData, legacyData;
        a->getStateInformation(fullData);
        auto xml = juce::AudioProcessor::getXmlFromBinary(fullData.getData(), int(fullData.getSize()));
        check(xml != nullptr && xml->hasTagName("OpenGrand"), "legacy xml");
        for (int i = xml->getNumChildElements() - 1; i >= 0; --i) {
            auto* child = xml->getChildElement(i);
            if (child->hasTagName("PARAM") && child->getStringAttribute("id") == "cpu")
                xml->removeChildElement(child, true);
        }
        juce::AudioProcessor::copyXmlToBinary(*xml, legacyData);
        b->setStateInformation(legacyData.getData(), int(legacyData.getSize()));
        auto* cpuB = findParamById(*b, "cpu");
        check(cpuB != nullptr && std::abs(cpuB->getValue() - 1.0f) < .001f, "legacy cpu must default to Full");
    }

    // Explicit CPU mode round-trip check (Eco=0, Balanced=1, Full=2)
    for (int mode : {0, 1, 2}) {
        auto* cpuA = findParamById(*a, "cpu");
        auto* cpuB = findParamById(*b, "cpu");
        const float norm = float(mode) * 0.5f;
        cpuA->setValueNotifyingHost(norm);
        juce::MemoryBlock modeData;
        a->getStateInformation(modeData);
        b->setStateInformation(modeData.getData(), int(modeData.getSize()));
        check(std::abs(cpuB->getValue() - norm) < .001f, "cpu mode round-trip");
    }

    // Reset check
    a->reset();
    a->processBlock(buf, midi);
    check(buf.getMagnitude(0, 512) == 0, "reset");

    // Stale reverb mode-switch regression checks (o-zhu repro)
    checkStaleReverb(1, "Full->Balanced->Full");
    checkStaleReverb(0, "Full->Eco->Full");

    std::puts("PASS editor, offset, two instances, param order, state/legacy restore, reset, and stale reverb checks");
}
