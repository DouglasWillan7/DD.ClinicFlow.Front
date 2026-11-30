// Converte o áudio da consulta em blocos PCM16. Mono: o microfone. Estéreo (teleconsulta): canal 0
// com o microfone do médico e canal 1 com o áudio da chamada, intercalados amostra a amostra, como a
// API espera. Um canal sem fonte (a chamada desconectada) segue como silêncio.
class Pcm16ChunkProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channels = options.processorOptions?.channels === 2 ? 2 : 1;
    this.buffers = Array.from({ length: this.channels }, () => []);
    this.chunkSamples = Math.max(128, Math.round(sampleRate * ((options.processorOptions?.chunkMilliseconds ?? 100) / 1000)));
  }
  process(inputs) {
    const input = inputs[0];
    if (!input?.[0]) return true;
    const frames = input[0].length;
    for (let channel = 0; channel < this.channels; channel += 1) {
      const data = input[channel];
      const buffer = this.buffers[channel];
      for (let index = 0; index < frames; index += 1) buffer.push(data ? data[index] : 0);
    }
    while (this.buffers[0].length >= this.chunkSamples) {
      const pcm = new Int16Array(this.chunkSamples * this.channels);
      for (let index = 0; index < this.chunkSamples; index += 1) {
        for (let channel = 0; channel < this.channels; channel += 1) {
          const sample = Math.max(-1, Math.min(1, this.buffers[channel][index]));
          pcm[index * this.channels + channel] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
      }
      for (const buffer of this.buffers) buffer.splice(0, this.chunkSamples);
      this.port.postMessage(pcm.buffer, [pcm.buffer]);
    }
    return true;
  }
}
registerProcessor("clinicflow-pcm16", Pcm16ChunkProcessor);
