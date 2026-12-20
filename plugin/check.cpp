#include <juce_audio_utils/juce_audio_utils.h>
#include <stdexcept>
void check(bool ok,const char* what){if(!ok)throw std::runtime_error(what);}
int main(){
    juce::ScopedJuceInitialiser_GUI gui;
    std::unique_ptr<juce::AudioProcessor> a(createPluginFilter()), b(createPluginFilter());
    for(auto* p:{a.get(),b.get()}) p->prepareToPlay(48000,512);
    {
        std::unique_ptr<juce::AudioProcessorEditor> editor(a->createEditor());
        auto image=editor->createComponentSnapshot(editor->getLocalBounds(),true,2);
        juce::FileOutputStream out(juce::File::getCurrentWorkingDirectory().getChildFile("Editor.png"));
        out.setPosition(0); out.truncate();
        check(juce::PNGImageFormat().writeImageToStream(image,out),"PNG");
    }
    juce::AudioBuffer<float> buf(2,512);
    juce::MidiBuffer midi;
    midi.addEvent(juce::MidiMessage::noteOn(1,60,1.f),13);
    a->processBlock(buf,midi);
    check(buf.getMagnitude(0,13)==0 && buf.getMagnitude(13,499)>.001,"offset");
    b->processBlock(buf,midi);
    check(buf.getMagnitude(0,512)==0,"instance leak");
    juce::MemoryBlock data;
    for(auto* param:a->getParameters()) param->setValueNotifyingHost(.29f);
    a->getStateInformation(data);
    b->setStateInformation(data.getData(),int(data.getSize()));
    for(int i=0;i<a->getParameters().size();i++)
        check(std::abs(a->getParameters()[i]->getValue()-b->getParameters()[i]->getValue())<.001,"state");
    a->reset(); a->processBlock(buf,midi);
    check(buf.getMagnitude(0,512)==0,"reset");
    puts("PASS editor, offset, two instances, state restore and reset");
}
