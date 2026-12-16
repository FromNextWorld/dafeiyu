package org.fromnextworld.dafeiyu.offline;
import java.io.File;
/** JVM-only replacement for Android Os.open/Os.fsync directory calls.
 * The original file sync and Files.move are executed. */
final class Sync318 { static void directory(File dir) {} }
