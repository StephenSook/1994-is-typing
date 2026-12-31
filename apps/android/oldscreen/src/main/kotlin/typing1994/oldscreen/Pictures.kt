package typing1994.oldscreen

import java.nio.ByteBuffer

/**
 * The light part of a camera picture (plane 0 of YUV_420_888), as the reader wants it. Null when the numbers do not fit.
 * The bytes stay in memory: nothing is written, sent or logged.
 */
fun greyPicture(plane: ByteBuffer, width: Int, height: Int, rowStride: Int): GreyPicture? {
    if (width !in 1..8192 || height !in 1..8192 || rowStride !in width..4 * 8192) return null
    val whole = rowStride.toLong() * height
    // The last row can end with the picture.
    val least = rowStride.toLong() * (height - 1) + width
    val source = plane.duplicate().apply { rewind() }
    if (width.toLong() * height > 16L shl 20 || source.remaining() < least) return null
    val bytes = ByteArray(minOf(whole, source.remaining().toLong()).toInt()).also(source::get)
    return GreyPicture(bytes, width.toUInt(), height.toUInt(), rowStride.toUInt())
}
