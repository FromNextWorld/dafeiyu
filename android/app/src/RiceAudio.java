package org.fromnextworld.dafeiyu.offline;
import android.media.*;
import android.os.Build;
import android.util.Base64;
import java.util.Arrays;

final class RiceAudio {
    private AudioTrack audio;
    private volatile boolean dead;
    synchronized double position(){return audio==null||dead?-1:audio.getPlaybackHeadPosition()/48.0;}
    void release(){dead=true;stopSound();}
    synchronized void stopSound(){
        if(audio!=null){try{audio.pause();audio.flush();}catch(RuntimeException ignored){}audio.release();audio=null;}
    }
    synchronized boolean playSound(String encoded,int offset,int length,int channels){
        if(dead||encoded.length()>7700000||offset<12||length<=0||length>5760000||
            channels<1||channels>2||length%(2*channels)!=0)return false;
        byte[] wav=null;
        try{
            stopSound();
            wav=Base64.decode(encoded,Base64.NO_WRAP);
            if(offset>wav.length-length)return false;
            AudioAttributes.Builder attr=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH);
            if(Build.VERSION.SDK_INT>=29)attr.setAllowedCapturePolicy(AudioAttributes.ALLOW_CAPTURE_BY_ALL);
            audio=new AudioTrack.Builder().setAudioAttributes(attr.build()).setAudioFormat(new AudioFormat.Builder()
                .setSampleRate(48000).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(channels==1?AudioFormat.CHANNEL_OUT_MONO:AudioFormat.CHANNEL_OUT_STEREO).build())
                .setBufferSizeInBytes(length).setTransferMode(AudioTrack.MODE_STATIC).build();
            if(audio.write(wav,offset,length)!=length||dead){stopSound();return false;}
            audio.play();return true;
        }catch(RuntimeException denied){stopSound();return false;}
        finally{if(wav!=null)Arrays.fill(wav,(byte)0);}
    }
}
