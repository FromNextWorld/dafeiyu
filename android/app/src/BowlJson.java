package org.fromnextworld.dafeiyu.offline;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Bounded UTF-8 JSON, same parser on Android and JVM. Reject ambiguous duplicate fields. */
final class BowlJson {
    static void require(boolean ok) throws IOException { if(!ok) throw new IOException("denied"); }
    static Map<String,Object> map(Object... args){
        Map<String,Object> m=new LinkedHashMap<>();
        for(int i=0;i<args.length;i+=2)m.put((String)args[i],args[i+1]);
        return m;
    }
    @SuppressWarnings("unchecked") static Map<String,Object> obj(Object o)throws IOException{
        require(o instanceof Map);return (Map<String,Object>)o;
    }
    static String str(Map<String,Object> m,String k)throws IOException{
        require(m.get(k) instanceof String); return (String)m.get(k);
    }
    static long num(Map<String,Object> m,String k)throws IOException{
        Object v=m.get(k);require(v instanceof Long || v instanceof Integer);return ((Number)v).longValue();
    }
    static byte[] bytes(Object o){return json(o).getBytes(StandardCharsets.UTF_8);}
    static String json(Object o){StringBuilder b=new StringBuilder(); append(b,o);return b.toString();}
    private static void append(StringBuilder b,Object o){
        if(o instanceof String){
            b.append('"');
            String s=(String)o;
            for(int i=0;i<s.length();i++){
                char c=s.charAt(i);
                if(c=='"'||c=='\\')b.append('\\').append(c);
                else if(c<32)b.append(String.format(Locale.ROOT,"\\u%04x",(int)c));
                else b.append(c);
            }
            b.append('"');
        } else if(o instanceof Map){
            b.append('{');boolean comma=false;
            for(Map.Entry<?,?> e:((Map<?,?>)o).entrySet()){
                if(comma)b.append(',');comma=true;
                append(b,e.getKey()); b.append(':');append(b,e.getValue());
            }
            b.append('}');
        } else if(o instanceof List){
            b.append('[');boolean comma=false;
            for(Object v:(List<?>)o){if(comma)b.append(',');comma=true;append(b,v);}b.append(']');
        } else if(o==null||o instanceof Boolean||o instanceof Number)b.append(o);
        else throw new IllegalArgumentException();
    }
    static Map<String,Object> parse(byte[] data)throws IOException{
        BowlJson p=new BowlJson();
        p.s=StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(data)).toString();
        Map<String,Object> m=obj(p.value(0));p.space();require(p.i==p.s.length());return m;
    }
    private String s; private int i,nodes;
    private void space(){while(i<s.length()&&" \r\n\t".indexOf(s.charAt(i))>=0)i++;}
    private boolean take(char c){space();if(i<s.length()&&s.charAt(i)==c){i++;return true;}return false;}
    private String string()throws IOException{
        require(take('"'));StringBuilder b=new StringBuilder();
        while(i<s.length()){
            char c=s.charAt(i++);require(c>=32);
            if(c=='"'){
                for(int j=0;j<b.length();j++){
                    char v=b.charAt(j);
                    if(Character.isHighSurrogate(v))require(++j<b.length()&&Character.isLowSurrogate(b.charAt(j)));
                    else require(!Character.isLowSurrogate(v));
                }
                return b.toString();
            }
            if(c=='\\'){
                require(i<s.length());char esc=s.charAt(i++);
                if(esc=='u'){
                    require(i+4<=s.length());int v=0;
                    for(int k=0;k<4;k++){int x=Character.digit(s.charAt(i++),16);require(x>=0);v=v*16+x;}
                    c=(char)v;
                }else{
                    int j="\"\\/bfnrt".indexOf(esc);require(j>=0);c="\"\\/\b\f\n\r\t".charAt(j);
                }
            }
            b.append(c);
        }
        throw new IOException("json");
    }
    private Object value(int depth)throws IOException{
        space();require(depth<=16&&++nodes<=180000&&i<s.length());
        if(take('{')){
            Map<String,Object> m=map();if(take('}'))return m;
            do{String k=string();require(!m.containsKey(k)&&take(':'));m.put(k,value(depth+1));}while(take(','));
            require(take('}'));return m;
        }
        if(take('[')){
            List<Object> a=new ArrayList<>();if(take(']'))return a;
            do{a.add(value(depth+1));}while(take(','));
            require(take(']'));return a;
        }
        if(s.charAt(i)=='"')return string();
        if(s.startsWith("true",i)){i+=4;return true;}
        if(s.startsWith("false",i)){i+=5;return false;}
        if(s.startsWith("null",i)){i+=4;return null;}
        int start=i;while(i<s.length()&&"-0123456789".indexOf(s.charAt(i))>=0)i++;
        require(i-start<=20&&i>start);String raw=s.substring(start,i);require(raw.matches("-?(0|[1-9][0-9]*)"));
        try{return Long.parseLong(raw);}catch(NumberFormatException e){throw new IOException("integer");}
    }
}
