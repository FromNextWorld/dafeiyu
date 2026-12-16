package lab.fish326a;
import java.nio.file.Files;
import java.nio.file.Paths;
public class LinkTest {
    public static void main(String[] args)throws Exception{
        try(Fish local=new Fish(new Fish.UI(){
            public boolean tap(){return true;}
            public void event(String state){}
        })){
            Files.write(Paths.get("pair.json"),local.pairing().getBytes("UTF-8"));
            Thread thread=new Thread(local::serve);
            thread.setDaemon(true);
            thread.start();
            ProcessBuilder cmd=new ProcessBuilder("node",args[0]);
            cmd.environment().put("DAFEIYU_LINK_DIR",Paths.get("").toAbsolutePath().toString());
            int result=cmd.inheritIO().start().waitFor();
            if(result!=0)throw new AssertionError("link");
        }
    }
}
